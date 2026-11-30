"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, UploadCloud, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function ImageUploadField({
  label,
  description,
  value,
  onChange,
  aspect = "square",
  disabled,
}: {
  label: string;
  description?: string;
  value: string;
  onChange: (url: string) => void;
  aspect?: "square" | "wide" | "icon";
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Upload failed");
        return;
      }
      onChange(data.url);
    } catch {
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  const previewClass =
    aspect === "wide"
      ? "h-36 w-full max-w-md object-cover"
      : aspect === "icon"
        ? "h-12 w-12 object-contain"
        : "h-16 w-16 object-contain";

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {value ? (
          <div className="relative">
            <img
              src={value}
              alt={label}
              className={cn(
                "rounded-lg border bg-muted/40",
                previewClass
              )}
            />
            {!disabled ? (
              <button
                type="button"
                onClick={() => onChange("")}
                className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white shadow"
                aria-label={`Remove ${label}`}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className={cn(
              "flex items-center justify-center rounded-lg border border-dashed bg-muted/30 text-muted-foreground",
              aspect === "wide" ? "h-36 w-full max-w-md" : "h-16 w-16"
            )}
          >
            <UploadCloud className="h-5 w-5" />
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
          {value ? "Replace" : "Upload"}
        </Button>
        <span className="text-xs text-muted-foreground">PNG, JPG, SVG or ICO · max 2MB</span>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
