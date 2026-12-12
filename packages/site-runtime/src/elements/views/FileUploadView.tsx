import React, { useRef, useState } from "react";
import type { FileUploadElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

export default function FileUploadView({
  element,
  rootProps,
  mode,
}: ViewProps<FileUploadElement>): React.JSX.Element {
  const settings = element.settings;
  const label = settings?.label || "Drop files here or click to upload";
  const description =
    settings?.description ||
    (settings?.maxSizeMb ? `Up to ${settings.maxSizeMb}MB` : "PNG, JPG, PDF up to 10MB");
  const disabled = Boolean(settings?.disabled);
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const handleFiles = (files: FileList | null): void => {
    if (!files || files.length === 0) return;
    setFileNames(Array.from(files).map((f) => f.name));
  };

  return (
    <div
      {...rootProps}
      onClick={(e) => {
        if (mode === "preview" && !disabled) {
          e.stopPropagation();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        if (mode === "preview" && !disabled) {
          e.preventDefault();
          setIsDragging(true);
        }
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        if (mode === "preview" && !disabled) {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }
      }}
      className={runtimeCn(
        "w-full rounded-xl border-2 border-dashed border-border bg-muted/20 px-6 py-8 text-center transition-colors flex flex-col items-center justify-center gap-2",
        !disabled && "hover:border-primary/50 hover:bg-muted/40 cursor-pointer",
        isDragging && "border-primary bg-primary/5",
        disabled && "opacity-50 cursor-not-allowed",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        name={settings?.name}
        accept={settings?.accept}
        multiple={settings?.multiple}
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
        className="hidden"
      />
      <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" x2="12" y1="3" y2="15" />
        </svg>
      </div>
      <div className="text-sm font-medium text-foreground">{label}</div>
      <div className="text-xs text-muted-foreground">{description}</div>
      {fileNames.length > 0 && (
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          {fileNames.map((name) => (
            <span
              key={name}
              className="rounded-md bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium"
            >
              {name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
