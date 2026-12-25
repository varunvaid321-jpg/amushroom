"use client";

import { useRef, useCallback, type ChangeEvent } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isNative, pickImageNative } from "@/lib/capacitor-camera";

const SLOT_LABELS = [
  "Top of cap",
  "Bottom / gills",
  "Stalk",
  "Environment",
  "Any view",
];

export const SLOT_ROLES = ["top", "gills", "stalk", "environment", "extra"];

/** The slot that says nothing about the angle. The first photo on a phone goes here, because we don't ask what it shows. */
const ANY_VIEW = 4;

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
  // Phones begin with one clear choice. After the first photo they see their photos plus the next empty angles,
  // four tiles in all (always at least one empty while there is room), so Analyze stays close.
  // Wider screens show all five from the start.
  const filled = Array.from({ length: 5 }, (_, i) => !!files[i] || !!previews[i]);
  const empty = !filled.includes(true);
  const photos = filled.filter(Boolean).length;
  const open = filled.flatMap((has, i) => (has ? [] : [i])).slice(0, Math.max(1, 4 - photos));

  // The button just used disappears after adding the first photo or removing one, so hand keyboard and screen
  // reader focus on: to Analyze when it can be used, otherwise to the photos themselves.
  const boxRef = useRef<HTMLDivElement>(null);
  const moveFocus = (toAnalyze: boolean) =>
    requestAnimationFrame(() => {
      const analyze = toAnalyze ? (document.getElementById("analyze-photos") as HTMLButtonElement | null) : null;
      (analyze && !analyze.disabled ? analyze : boxRef.current)?.focus({ preventScroll: true });
    });

  return (
    <div ref={boxRef} tabIndex={-1} role="group" aria-label="Your mushroom photos" className="outline-none">
      {empty && <FirstPhoto onAddFile={(file) => { onAddFile(file, ANY_VIEW); moveFocus(true); }} disabled={disabled} />}
      <p className={cn("mb-3 text-center text-sm text-muted-foreground", empty && "hidden sm:block")}>
        Start with one photo. Extra angles can help narrow down the matches.
      </p>
      <div className={cn("grid-cols-2 gap-3 sm:grid sm:grid-cols-3 lg:grid-cols-5 tight:grid-cols-[repeat(auto-fill,minmax(min(100%,7.5rem),1fr))]", empty ? "hidden" : "grid")}>
        {Array.from({ length: 5 }, (_, i) => (
          <Slot
            key={i}
            index={i}
            label={SLOT_LABELS[i]}
            file={files[i]}
            preview={previews[i]}
            onAddFile={onAddFile}
            onRemove={() => { onRemoveSlot(i); moveFocus(false); }}
            disabled={disabled}
            className={cn(filled[i] || open.includes(i) ? "flex" : "hidden sm:flex", i === ANY_VIEW && filled[i] && "order-first sm:order-none")}
          />
        ))}
      </div>
    </div>
  );
}

/** Phones only: the first step, as two full-width buttons. The photo is kept as "any view". */
function FirstPhoto({ onAddFile, disabled }: { onAddFile: (file: File) => void; disabled?: boolean }) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const add = (file: File | null | undefined) => {
    if (file) onAddFile(file);
  };
  const pick = async (source: "camera" | "gallery") => {
    if (isNative()) add(await pickImageNative(source));
    else (source === "camera" ? cameraRef : galleryRef).current?.click();
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    add(e.target.files?.[0]);
    e.target.value = "";
  };

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-5 text-center sm:hidden tight:p-3">
      <h2 className="text-lg font-semibold text-foreground">Add a photo of your mushroom</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Any clear photo will do. The cap is a good start, and you can add other angles next.
      </p>
      <Button size="lg" disabled={disabled} onClick={() => pick("camera")} className="mt-4 h-auto min-h-12 w-full py-2 whitespace-normal tight:px-2 tight:has-[>svg]:px-2 bg-primary text-base text-primary-foreground hover:bg-primary/90">
        <Camera className="mr-2 h-5 w-5" />
        Take a photo
      </Button>
      <Button size="lg" variant="outline" disabled={disabled} onClick={() => pick("gallery")} className="mt-3 h-auto min-h-12 w-full py-2 whitespace-normal tight:px-2 tight:has-[>svg]:px-2 text-base">
        <ImagePlus className="mr-2 h-5 w-5" />
        Choose a photo
      </Button>
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onChange} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onChange} />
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
  className,
}: {
  index: number;
  label: string;
  file: File | null;
  preview: string | null;
  onAddFile: (file: File, slotIndex: number) => void;
  onRemove: () => void;
  disabled?: boolean;
  className?: string;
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
      id={`photo-slot-${index}`}
      className={cn(
        "group relative aspect-square min-w-0 scroll-mt-24 flex-col items-center justify-center rounded-xl border-2 border-dashed transition-colors",
        hasImage
          ? "overflow-hidden border-primary/30 bg-muted/30"
          : "border-border tight:aspect-auto hover:border-primary/50 hover:bg-muted/20",
        disabled && "pointer-events-none opacity-50",
        className,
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
              data-slot-add={index}
              className="rounded-xl bg-muted/50 p-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
              aria-label={`Select photo for ${label}`}
            >
              <ImagePlus className="h-7 w-7" />
            </button>
            <button
              onClick={handleCamera}
              className="rounded-xl bg-muted/50 p-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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
