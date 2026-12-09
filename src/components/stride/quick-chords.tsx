"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronRight, Music2, Pencil, Minus, Plus } from "lucide-react";
import { saveChordSheet } from "@/app/chord-actions";
import { extractChordSheet } from "@/lib/chord-sheet";
import { ChordTiles } from "@/components/stride/chord-tiles";
import { DialogShell } from "@/components/stride/dialog-shell";
import { SongSetup } from "@/components/stride/song-setup";
import { useToast } from "@/components/stride/toast-provider";
import { buttonVariants } from "@/components/ui/button";

export function QuickChords({ itemId, name, initialContent, ready, tuning, capo }: {
  itemId: string; name: string; initialContent: string; ready: boolean; tuning: string; capo: number | null;
}) {
  const [saved, setSaved] = useState(initialContent);
  const [draft, setDraft] = useState(initialContent);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [beforeExtract, setBeforeExtract] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(28);
  const [pending, startTransition] = useTransition();
  const saving = useRef(false);
  const { showToast } = useToast();
  const dirty = draft.trim() !== saved.trim();

  useEffect(() => {
    if (!open || !dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [open, dirty]);

  function close() {
    if (saving.current) return;
    if (dirty) { setDiscardPrompt(true); return; }
    setOpen(false);
  }

  function save() {
    if (saving.current || !ready) return;
    saving.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveChordSheet(itemId, draft);
        if (!result.success) { setError(result.error); return; }
        setSaved(draft.trim()); setDraft(draft.trim()); setEditing(false);
        setDiscardPrompt(false); setBeforeExtract(null);
        showToast("Quick chords saved.");
      } catch { setError("Could not save. Your changes are still here—try again."); }
      finally { saving.current = false; }
    });
  }

  return <>
    <button type="button" onClick={() => { setDraft(saved); setEditing(!saved); setOpen(true); setError(null); setDiscardPrompt(false); setBeforeExtract(null); }} className="flex min-h-20 w-full items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-4 text-left transition-colors hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-stone-500">
      <Music2 className="size-5 shrink-0 text-stone-500" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-stone-950">Quick Chords</span><span className="mt-1 block text-xs text-stone-500">{saved ? "Open your chord sheet" : "Add a pocket-sized chord sheet"}</span></span>
      <ChevronRight className="size-4 shrink-0 text-stone-400" aria-hidden="true" />
    </button>
    <DialogShell open={open} onOpenChange={(value) => { if (!value) close(); }} title={name} description="Quick Chords · Only you" size="full">
      <div className="mx-auto grid w-full max-w-3xl gap-4">
        <div className="sticky -top-5 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-white px-1 py-2">
          <SongSetup tuning={tuning} capo={capo} />
          {!editing ? <div className="flex items-center gap-1">
            <button type="button" aria-label="Smaller chords" disabled={fontSize <= 18} onClick={() => setFontSize((size) => size - 2)} className={buttonVariants({ variant: "ghost", size: "icon" })}><Minus aria-hidden="true" /></button>
            <button type="button" aria-label="Larger chords" disabled={fontSize >= 44} onClick={() => setFontSize((size) => size + 2)} className={buttonVariants({ variant: "ghost", size: "icon" })}><Plus aria-hidden="true" /></button>
            <button type="button" disabled={!ready} onClick={() => setEditing(true)} className={buttonVariants({ variant: "outline", size: "sm" })}><Pencil aria-hidden="true" />Edit</button>
          </div> : null}
        </div>
        {!ready ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Quick Chords needs a database update before it can save. Run migration 0028.</p> : null}
        {discardPrompt ? <div role="alert" className="rounded-xl border border-stone-200 bg-stone-50 p-4"><p className="text-sm font-medium">Discard unsaved chords?</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => setDiscardPrompt(false)} className={buttonVariants({ variant: "outline" })}>Keep Editing</button><button type="button" onClick={() => { setDraft(saved); setDiscardPrompt(false); setOpen(false); }} className={buttonVariants({ variant: "ghost" })}>Discard Changes</button></div></div> : null}
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
        {editing ? <form onSubmit={(event) => { event.preventDefault(); save(); }} className="grid gap-3">
          <label htmlFor={`chords-${itemId}`} className="text-sm font-medium text-stone-700">Your chord sheet</label>
          <textarea id={`chords-${itemId}`} autoFocus disabled={pending || !ready} value={draft} onChange={(event) => { setDraft(event.target.value); setError(null); }} maxLength={12000} spellCheck={false} autoCapitalize="off" autoCorrect="off" placeholder={"[Verse]\nG  D  Em  C\n\n[Chorus]\nC  G  D  D"} className="min-h-[45dvh] w-full resize-y rounded-xl border border-stone-300 bg-white p-4 font-mono text-base leading-loose text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-500" />
          <p className="text-xs leading-5 text-stone-500">Type your progression, or paste notes you have permission to use.</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2"><button type="button" disabled={pending || !ready || !draft.trim()} onClick={() => { const extracted = extractChordSheet(draft); if (!extracted) { setError("No chord lines found. You can still edit your sheet by hand."); return; } setBeforeExtract(draft); setDraft(extracted); setError(null); }} className={buttonVariants({ variant: "ghost", size: "sm" })}>Keep Chords Only</button>{beforeExtract !== null ? <button type="button" disabled={pending} onClick={() => { setDraft(beforeExtract); setBeforeExtract(null); }} className={buttonVariants({ variant: "ghost", size: "sm" })}>Undo</button> : null}</div>
            <button type="submit" disabled={pending || !ready || !dirty} className={buttonVariants()}>{pending ? "Saving…" : "Save Chords"}</button>
          </div>
        </form> : saved ? <ChordTiles content={saved} fontSize={fontSize} /> : <p className="text-sm text-stone-500">No chords yet. Tap Edit to add your progression.</p>}
      </div>
    </DialogShell>
  </>;
}
