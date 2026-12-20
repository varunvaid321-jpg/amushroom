"use client";

import { useCallback, useEffect, useState } from "react";
import { listUploads, type UploadSummary } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { Container } from "@/components/layout/container";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confidenceColor } from "@/lib/format-utils";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  History,
  ExternalLink,
  ImageIcon,
  AlertTriangle,
  BookOpen,
} from "lucide-react";
import { track } from "@/lib/track";

const PAGE_SIZE = 10;

interface HistoryTableProps {
  onLoadUpload: (uploadId: string) => void;
  refreshKey?: number;
}

export function HistoryTable({ onLoadUpload, refreshKey }: HistoryTableProps) {
  const { user } = useAuth();
  const [uploads, setUploads] = useState<UploadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const fetchUploads = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await listUploads(100);
      setUploads(data);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchUploads();
  }, [fetchUploads, refreshKey]);

  if (!user) return null;

  const totalPages = Math.max(1, Math.ceil(uploads.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(page, totalPages);
  const startIdx = (safeCurrentPage - 1) * PAGE_SIZE;
  const pageUploads = uploads.slice(startIdx, startIdx + PAGE_SIZE);

  if (loading) {
    return (
      <section className="border-t border-border/50 py-12">
        <Container>
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        </Container>
      </section>
    );
  }

  if (uploads.length === 0) {
    return (
      <section className="border-t border-border/50 py-12">
        <Container>
          <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
            <History className="mb-2 h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm">No identification history yet.</p>
          </div>
        </Container>
      </section>
    );
  }

  return (
    <section className="border-t border-border/50 py-12">
      <Container>
        <div className="mb-6 flex items-center justify-between">
          <h2 className="font-[family-name:var(--font-heading)] text-2xl font-bold text-foreground">
            Identification History
          </h2>
          <span className="text-sm text-muted-foreground">
            {uploads.length} scan{uploads.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Stats row */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatPill label="Total Scans" value={uploads.length} />
          <StatPill
            label="Photos Analyzed"
            value={uploads.reduce((s, u) => s + u.imageCount, 0)}
          />
          <StatPill
            label="Avg Confidence"
            value={(() => {
              const withConf = uploads.filter((u) => u.primaryConfidence != null);
              return `${withConf.length > 0 ? Math.round(withConf.reduce((s, u) => s + u.primaryConfidence!, 0) / withConf.length) : 0}%`;
            })()}
          />
          <StatPill
            label="Unique Species"
            value={new Set(uploads.map((u) => u.primaryMatch)).size}
          />
        </div>

        {/* Phone: one compact card per scan (Varun, Dec 20 2026) */}
        <ul className="divide-y divide-border/30 overflow-hidden rounded-xl border border-border/50 sm:hidden">
          {pageUploads.map((u) => (
            <HistoryCard key={u.id} upload={u} onView={() => { track("button_click", { button: "view_scan", uploadId: u.id }); onLoadUpload(u.id); }} />
          ))}
        </ul>

        {/* Table (tablet and desktop) */}
        <div className="hidden overflow-hidden rounded-xl border border-border/50 sm:block">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 bg-muted/30">
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    Date
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    Photos
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    Top Match
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    Confidence
                  </th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                    Summary
                  </th>
                  <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageUploads.map((u) => (
                  <HistoryRow key={u.id} upload={u} onView={() => { track("button_click", { button: "view_scan", uploadId: u.id }); onLoadUpload(u.id); }} />
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={safeCurrentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <Button
                key={p}
                variant={p === safeCurrentPage ? "default" : "ghost"}
                size="sm"
                className={
                  p === safeCurrentPage
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                }
                onClick={() => setPage(p)}
              >
                {p}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="sm"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </Container>
    </section>
  );
}

function HistoryRow({
  upload,
  onView,
}: {
  upload: UploadSummary;
  onView: () => void;
}) {
  const date = new Date(upload.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const time = new Date(upload.createdAt).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const topMatch = upload.topMatches[0];
  const isLowConfidence = (upload.primaryConfidence ?? 0) < 30;
  const displayName = isLowConfidence
    ? "No confident match"
    : topMatch?.commonName || upload.primaryMatch;
  const sciName = isLowConfidence
    ? "Confidence too low"
    : topMatch?.scientificName || upload.primaryMatch;

  // Build summary from available matches
  const matchSummary = isLowConfidence
    ? "Try clearer photos from multiple angles"
    : upload.topMatches.length > 1
      ? `Also: ${upload.topMatches
          .slice(1)
          .filter((m) => m.confidence >= 30)
          .map((m) => m.commonName)
          .join(", ") || "No other confident matches"}`
      : "Single match";

  return (
    <tr className={`border-b border-border/30 transition-colors hover:bg-muted/20 ${isLowConfidence ? "opacity-60" : ""}`}>
      <td className="px-4 py-3">
        <div className="text-foreground">{date}</div>
        <div className="text-xs text-muted-foreground">{time}</div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          {upload.coverImageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={upload.coverImageUrl}
              alt=""
              className="h-8 w-8 rounded object-contain bg-black/40"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          ) : (
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="text-foreground/80">
            {upload.imageCount} photo{upload.imageCount !== 1 ? "s" : ""}
          </span>
        </div>
      </td>
      <td className="px-4 py-3">
        <div className={`font-medium ${isLowConfidence ? "text-muted-foreground italic" : "text-foreground"}`}>{displayName}</div>
        <div className="text-xs italic text-muted-foreground">{sciName}</div>
      </td>
      <td className="px-4 py-3">
        <span
          className={`font-bold tabular-nums ${confidenceColor(upload.primaryConfidence ?? 0)}`}
        >
          {upload.primaryConfidence ?? 0}%
        </span>
        {upload.mixedSpecies && (
          <><AlertTriangle className="ml-1 inline h-3 w-3 text-yellow-400" aria-hidden="true" /><span className="sr-only">Warning: photos may show more than one species</span></>
        )}
      </td>
      <td className="max-w-[200px] px-4 py-3">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-xs text-muted-foreground">{matchSummary}</p>
          {upload.userStory && (
            <BookOpen className="h-3 w-3 shrink-0 text-primary/60" aria-label="Has journal entry" />
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        {isLowConfidence ? (
          <span className="text-xs text-muted-foreground/50">No results</span>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={onView}
            className="text-primary hover:text-primary/80"
          >
            View
            <ExternalLink className="ml-1 h-3 w-3" />
          </Button>
        )}
      </td>
    </tr>
  );
}


function HistoryCard({ upload, onView }: { upload: UploadSummary; onView: () => void }) {
  const d = new Date(upload.createdAt);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + (sameYear ? "" : ` '${String(d.getFullYear()).slice(-2)}`);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const photos = `${upload.imageCount} photo${upload.imageCount !== 1 ? "s" : ""}`;
  const top = upload.topMatches[0];
  const low = (upload.primaryConfidence ?? 0) < 30;
  const name = low ? "No confident match" : top?.commonName || upload.primaryMatch;
  const sci = low ? "Try clearer photos from several angles" : top?.scientificName || "";
  const body = (
    <>
      {upload.coverImageUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={upload.coverImageUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-black/40 object-cover"
          onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
      ) : (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted/30"><ImageIcon className="h-4 w-4 text-muted-foreground" /></div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className={`min-w-0 flex-1 truncate text-[15px] font-medium leading-tight ${low ? "italic text-muted-foreground" : "text-foreground"}`}>{name}</p>
          <span className={`shrink-0 text-sm font-bold tabular-nums ${confidenceColor(upload.primaryConfidence ?? 0)}`}>{upload.primaryConfidence ?? 0}%</span>
          {upload.mixedSpecies && (<><AlertTriangle className="h-3 w-3 shrink-0 self-center text-yellow-400" aria-hidden="true" /><span className="sr-only">Warning: photos may show more than one species</span></>)}
        </div>
        {sci && <p className={`text-xs italic text-muted-foreground ${low ? "" : "truncate"}`}>{sci}</p>}
        <p className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-xs leading-4 text-muted-foreground">
          <span>{date} · {time} ·</span>
          <span className="inline-flex items-center gap-0.5" title={photos}>
            <ImageIcon className="h-3 w-3 shrink-0" aria-hidden="true" />{upload.imageCount}
            <span className="sr-only">{` ${photos.replace(/^\d+ /, "")}`}</span>
          </span>
          {upload.userStory && (<><BookOpen className="h-3 w-3 shrink-0 text-primary/60" aria-hidden="true" /><span className="sr-only">Has journal entry</span></>)}
        </p>
      </div>
      {!low && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </>
  );
  return (
    <li className={low ? "opacity-60" : ""}>
      {low ? (
        <div className="flex items-center gap-3 px-3 py-3">{body}</div>
      ) : (
        <button type="button" onClick={onView} className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors active:bg-muted/30">{body}</button>
      )}
    </li>
  );
}

function StatPill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border/50 bg-muted/20 px-4 py-3 text-center">
      <p className="text-lg font-bold text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
