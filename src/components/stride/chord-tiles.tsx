import { parseChordSections } from "@/lib/chord-sheet";

export function ChordTiles({ content, fontSize }: { content: string; fontSize: number }) {
  return <div className="grid gap-5" aria-label="Chord progression">
    {parseChordSections(content).map((section, index) => <section key={index} aria-label={section.title || "Chords"} className="min-w-0">
      {section.title ? <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{section.title}</h3> : null}
      <div className="flex flex-wrap items-center gap-1.5" style={{ fontSize }}>
        {section.tokens.map((token, position) => token.kind === "chord" ?
          <span key={position} className="inline-flex max-w-full items-center justify-center rounded-lg bg-stone-100 px-3 py-2 font-sans font-bold leading-tight tracking-tight text-stone-950 [overflow-wrap:anywhere]">{token.text}</span> : token.kind === "marker" ?
          <span key={position} className="px-1 text-sm font-semibold text-stone-500">{token.text}</span> :
          <p key={position} className="w-full break-words text-sm leading-relaxed text-stone-500">{token.text}</p>)}
      </div>
    </section>)}
  </div>;
}
