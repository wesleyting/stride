"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Collapsed on phones, unchanged content on desktop. No duplicate controls/IDs. */
export function MobileSongSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="min-w-0">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 text-sm font-medium text-stone-600 hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-stone-500 md:hidden">
      {title}<ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
    <div id={id} className={open ? "mt-2 md:mt-0" : "hidden md:block"}>{children}</div>
  </div>;
}
