"use client";

import { useRef, useCallback } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNative, pickImageNative } from "@/lib/capacitor-camera";

const SLOT_LABELS = [
  "Top of cap",
  "Bottom / gills",
  "Stalk",
  "Environment",
  "Extra detail",
];

export const SLOT_ROLES = ["top", "gills", "stalk", "environment", "extra"];

interface PhotoSlotsProps {
  files: (File | null)[];
  previews: (string | null)[];
  onAddFile: (file: File, slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  disabled?: boolean;
}

export function PhotoSlots({
  files,
  previews,
  onAddFile,
  onRemoveSlot,
  disabled,
}: PhotoSlotsProps) {
  return (
    <div>
      <p className="mb-3 text-center text-sm text-muted-foreground">
        Start with one photo. Extra angles can help narrow down the matches.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 tight:grid-cols-[repeat(auto-fill,minmax(min(100%,7.5rem),1fr))]">
        {Array.from({ length: 5 }, (_, i) => (
          <Slot
            key={i}
            index={i}
            label={SLOT_LABELS[i]}
            file={files[i]}
            preview={previews[i]}
            onAddFile={onAddFile}
            onRemove={() => onRemoveSlot(i)}
            disabled={disabled}
          />
        ))}
      </div>
    </div>
  );
}

function Slot({
  index,
  label,
  file,
  preview,
  onAddFile,
  onRemove,
  disabled,
}: {
  index: number;
  label: string;
  file: File | null;
  preview: string | null;
  onAddFile: (file: File, slotIndex: number) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const hasImage = !!file || !!preview;
  const displayPreview = preview || (file ? URL.createObjectURL(file) : null);

  const handleGallery = useCallback(async () => {
    if (isNative()) {
      const f = await pickImageNative('gallery');
      if (f) onAddFile(f, index);
    } else {
      inputRef.current?.click();
    }
  }, [onAddFile, index]);

  const handleCamera = useCallback(async () => {
    if (isNative()) {
      const f = await pickImageNative('camera');
      if (f) onAddFile(f, index);
    } else {
      cameraRef.current?.click();
    }
  }, [onAddFile, index]);

  return (
    <div
      className={cn(
        "group relative flex aspect-square min-w-0 flex-col items-center justify-center rounded-xl border-2 border-dashed transition-colors",
        hasImage
          ? "overflow-hidden border-primary/30 bg-muted/30"
          : "border-border tight:aspect-auto hover:border-primary/50 hover:bg-muted/20",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      {hasImage && displayPreview ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={displayPreview}
            alt={label}
            className="absolute inset-0 h-full w-full object-contain bg-black/40"
          />
          <button
            onClick={onRemove}
            className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100"
            aria-label={`Remove ${label}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 px-2 py-1">
            <span className="text-xs font-medium text-white/90">{label}</span>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 px-1 py-3 text-center">
          <span className="max-w-full text-sm font-medium text-muted-foreground [overflow-wrap:break-word]">{label}</span>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={handleGallery}
              className="rounded-xl bg-muted/50 p-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={`Select photo for ${label}`}
            >
              <ImagePlus className="h-7 w-7" />
            </button>
            <button
              onClick={handleCamera}
              className="rounded-xl bg-muted/50 p-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={`Take photo for ${label}`}
            >
              <Camera className="h-7 w-7" />
            </button>
          </div>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onAddFile(f, index);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onAddFile(f, index);
          e.target.value = "";
        }}
      />
    </div>
  );
}
