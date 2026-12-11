"use client";

import Image from "next/image";
import { useState } from "react";
import { ExternalLink, Images } from "lucide-react";
import { DialogShell } from "@/components/stride/dialog-shell";
import { buttonVariants } from "@/components/ui/button";

type BoardImage = { storage_path: string; file_name: string; mime_type: string; signed_url?: string };

export function ImageBoard({ media }: { media: BoardImage[] }) {
  const images = media.filter((item) => item.mime_type.startsWith("image/") && item.signed_url);
  const [open, setOpen] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [columns, setColumns] = useState(2);
  if (images.length < 2) return null;
  const visible = images.filter((image) => !excluded.includes(image.storage_path));

  return <>
    <button type="button" onClick={() => setOpen(true)} className={buttonVariants({ variant: "outline", size: "sm" })}><Images aria-hidden="true" />View Together</button>
    <DialogShell open={open} onOpenChange={setOpen} title="View Images Together" size="full">
      <div className="sticky -top-5 z-10 mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 bg-white py-3">
        <details className="max-w-full"><summary className="cursor-pointer rounded-md py-2 text-sm font-medium text-stone-700 focus-visible:ring-2 focus-visible:ring-stone-500">Choose Images ({visible.length} of {images.length})</summary>
          <div className="grid max-h-48 gap-2 overflow-y-auto py-3">{images.map((item, index) => <label key={item.storage_path} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={!excluded.includes(item.storage_path)} onChange={(event) => setExcluded((current) => event.target.checked ? current.filter((path) => path !== item.storage_path) : [...current, item.storage_path])} /><span className="min-w-0 break-words">{index + 1}. {item.file_name}</span></label>)}</div>
        </details>
        <div role="group" aria-label="Image columns" className="hidden items-center gap-1 sm:flex"><span className="mr-2 text-xs text-stone-500">Columns</span>{[1, 2, 3].map((value) => <button key={value} type="button" aria-label={`${value} ${value === 1 ? "column" : "columns"}`} aria-pressed={columns === value} onClick={() => setColumns(value)} className={buttonVariants({ variant: columns === value ? "default" : "outline", size: "icon-sm" })}>{value}</button>)}</div>
      </div>
      {visible.length ? <div className={`grid items-start gap-4 ${columns === 3 ? "sm:grid-cols-3" : columns === 2 ? "sm:grid-cols-2" : "grid-cols-1"}`}>
        {visible.map((item) => <figure key={item.storage_path} className="min-w-0 overflow-hidden rounded-lg border border-stone-200 bg-white">
          <a href={item.signed_url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.file_name} in a new tab`} className="block focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-500"><Image src={item.signed_url!} alt={item.file_name} width={1600} height={1000} unoptimized className="h-auto w-full" /></a>
          <figcaption className="flex items-center gap-2 border-t border-stone-100 px-3 py-2 text-xs text-stone-500"><span className="min-w-0 flex-1 truncate">{item.file_name}</span><a href={item.signed_url} target="_blank" rel="noopener noreferrer" aria-label={`Open original ${item.file_name}`} className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-stone-100"><ExternalLink className="size-4" aria-hidden="true" /></a></figcaption>
        </figure>)}
      </div> : <p className="py-8 text-center text-sm text-stone-500">Choose an image above to add it to this view.</p>}
    </DialogShell>
  </>;
}
