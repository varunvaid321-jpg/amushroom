"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { identify, getUploadDetail, saveStory as apiSaveStory, type ImageMeta } from "@/lib/api";
import type { ScanResult } from "@/lib/scan-result";
import { prepareImageForUpload } from "@/lib/image-utils";
import { SLOT_ROLES } from "@/components/upload/photo-slots";

export type ResultsState = "idle" | "loading" | "ready";

export function useUploads() {
  const [files, setFiles] = useState<(File | null)[]>(Array(5).fill(null));
  const [previews, setPreviews] = useState<(string | null)[]>(Array(5).fill(null));
  const [resultsState, setResultsState] = useState<ResultsState>("idle");
  // One scan is one object, so a part of an older scan can never stay next to a newer one
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [isSavedScan, setIsSavedScan] = useState(false);
  const [qualityNotice, setQualityNotice] = useState<string>("");
  const [statusText, setStatusText] = useState("");
  const [currentUploadId, setCurrentUploadId] = useState<string | null>(null);
  const [uploadStory, setUploadStory] = useState<string | null>(null);
  // Goes up whenever the photos or the scan change. An answer to an older number is thrown away.
  const [scanNumber, setScanNumber] = useState(0);
  const latest = useRef(0);

  /** Empties the results and makes every answer still on its way out of date. */
  const startOver = useCallback((keepAddress = false) => {
    latest.current += 1;
    setScanNumber(latest.current);
    setResultsState("idle");
    setScan(null);
    setIsSavedScan(false);
    setQualityNotice("");
    setStatusText("");
    setCurrentUploadId(null);
    setUploadStory(null);
    const url = new URL(window.location.href);
    if (!keepAddress && url.searchParams.has("uploadId")) {
      url.searchParams.delete("uploadId");
      window.history.replaceState({}, "", url.toString());
    }
    return latest.current;
  }, []);

  const photoCount = files.reduce((count, file, i) => count + (file || previews[i] ? 1 : 0), 0);

  const addFile = useCallback((file: File, slotIndex: number) => {
    setFiles((prev) => {
      const next = [...prev];
      next[slotIndex] = file;
      return next;
    });
    setPreviews((prev) => {
      const next = [...prev];
      next[slotIndex] = URL.createObjectURL(file);
      return next;
    });
    startOver();
  }, [startOver]);

  const removeSlot = useCallback((index: number) => {
    setFiles((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
    setPreviews((prev) => {
      const next = [...prev];
      if (next[index]) URL.revokeObjectURL(next[index]!);
      next[index] = null;
      return next;
    });
    startOver(); // the old result belonged to the old set of photos
  }, [startOver]);

  const clearAll = useCallback(() => {
    previews.forEach((p) => p && URL.revokeObjectURL(p));
    setFiles(Array(5).fill(null));
    setPreviews(Array(5).fill(null));
    startOver();
  }, [previews, startOver]);

  const analyze = useCallback(async () => {
    const slotEntries = files
      .map((f, i) => (f ? { file: f, index: i } : null))
      .filter((e): e is { file: File; index: number } => e !== null);

    if (slotEntries.length === 0) return;

    const mine = startOver();
    setResultsState("loading");
    setStatusText("Preparing images...");

    try {
      const prepared = await Promise.all(
        slotEntries.map((e) => prepareImageForUpload(e.file)),
      );

      const images = prepared.map((p) => {
        const raw = p.base64;
        const commaIdx = raw.indexOf(",");
        return commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
      });
      const photoRoles = slotEntries.map((e) => SLOT_ROLES[e.index]);
      const imageMeta: ImageMeta[] = slotEntries.map((e, i) => ({
        filename: e.file.name,
        mimeType: prepared[i].mimeType,
        size: prepared[i].size,
      }));

      // Check for blank images
      const blankCount = prepared.filter((p) => p.quality.blankLike).length;
      const lowDetailCount = prepared.filter((p) => p.quality.lowDetail).length;
      if (blankCount === prepared.length) {
        throw new Error(
          "All photos appear blank or extremely low detail. Please upload clear mushroom photos.",
        );
      }

      let notice = "";
      if (blankCount > 0) {
        notice = `${blankCount} photo(s) appear blank and may not contribute to identification.`;
      } else if (lowDetailCount > 0) {
        notice = `${lowDetailCount} photo(s) are low detail — clearer images may improve results.`;
      }

      if (latest.current !== mine) return;
      setStatusText("Identifying...");
      const result = await identify(images, photoRoles, imageMeta);
      if (latest.current !== mine) return;

      setScan(result);
      setQualityNotice(notice);
      setCurrentUploadId(result.uploadId);
      setResultsState("ready");
      setStatusText("");

      // Update URL with uploadId
      if (result.uploadId) {
        const url = new URL(window.location.href);
        url.searchParams.set("uploadId", result.uploadId);
        window.history.replaceState({}, "", url.toString());
      }
    } catch (err) {
      if (latest.current !== mine) return;
      setResultsState("idle");
      setStatusText(err instanceof Error ? err.message : "Identification failed.");
    }
  }, [files, startOver]);

  const loadSavedUpload = useCallback(async (uploadId: string) => {
    const mine = startOver(true); // the address keeps the scan's id, so a reload tries again
    setIsSavedScan(true);
    setResultsState("loading");
    setStatusText("Loading saved scan...");
    try {
      const detail = await getUploadDetail(uploadId);
      if (latest.current !== mine) return;
      // Show saved images as previews
      const newPreviews: (string | null)[] = Array(5).fill(null);
      detail.images.forEach((img) => {
        const idx = SLOT_ROLES.indexOf(img.role);
        if (idx >= 0) newPreviews[idx] = img.previewUrl;
      });
      setPreviews(newPreviews);
      setFiles(Array(5).fill(null)); // No File objects for saved uploads

      setScan(detail.scan);
      setCurrentUploadId(uploadId);
      setUploadStory(detail.userStory);
      setResultsState("ready");
      setStatusText("");

      const url = new URL(window.location.href);
      url.searchParams.set("uploadId", uploadId);
      window.history.replaceState({}, "", url.toString());
    } catch {
      if (latest.current !== mine) return;
      setResultsState("idle");
      setIsSavedScan(false);
      setStatusText("Failed to load saved scan.");
    }
  }, [startOver]);

  // Load from URL on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("uploadId");
      if (id) loadSavedUpload(id);
    } catch {
      // ignore — URL parse can fail in some environments
    }
  }, [loadSavedUpload]);

  const saveStory = useCallback(async (story: string) => {
    if (!currentUploadId) return;
    const mine = latest.current;
    await apiSaveStory(currentUploadId, story);
    if (latest.current === mine) setUploadStory(story);
  }, [currentUploadId]);

  // Handle popstate
  useEffect(() => {
    const handler = () => {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("uploadId");
      if (id) loadSavedUpload(id);
    };
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, [loadSavedUpload]);

  return {
    files,
    previews,
    photoCount,
    resultsState,
    scan,
    scanNumber,
    isSavedScan,
    qualityNotice,
    statusText,
    currentUploadId,
    uploadStory,
    addFile,
    removeSlot,
    clearAll,
    analyze,
    loadSavedUpload,
    saveStory,
  };
}
