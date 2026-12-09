/** Conservative extraction: keep chord-only lines, section names and marked inline chords.
 * Do not infer chords from words in lyric lines or collapse repeated chord changes.
 */
const chord = /^[A-G](?:#|b|♯|♭)?(?:(?:maj|min|dim|aug|sus|add|m|M|ø|°|Δ|\+|\d|[#b])|\([^\s()]+\))*(?:\/[A-G](?:#|b|♯|♭)?)?$/;
const sectionName = /^(?:intro|verse|chorus|pre[ -]?chorus|bridge|outro|interlude|instrumental|solo|refrain|coda)(?:\s+\d+)?$/i;

function sheetLines(input: string) {
  // Pasted pages sometimes flatten every section onto a single line.
  return input.replace(/\r\n?/g, "\n").replace(/\[([^\[\]\n]+)\]/g, (full, label: string, offset: number, source: string) => sectionName.test(label.trim()) ? `${offset > 0 && source[offset - 1] !== "\n" ? "\n" : ""}[${label.trim()}]${source[offset + full.length] !== "\n" ? "\n" : ""}` : full).split("\n");
}

export type ChordSection = { title: string; tokens: { text: string; kind: "chord" | "marker" | "note" }[] };

/** Display-only reflow: retain order/repeats, ignore source spacing and line breaks. */
export function parseChordSections(input: string): ChordSection[] {
  const sections: ChordSection[] = [];
  let current: ChordSection = { title: "", tokens: [] };
  for (const raw of sheetLines(input)) {
    const line = raw.trim();
    if (!line) continue;
    const label = line.replace(/^\[/, "").replace(/\]?:?$/, "").trim();
    if (sectionName.test(label)) {
      if (current.title || current.tokens.length) sections.push(current);
      current = { title: label, tokens: [] };
      continue;
    }
    const text = line.replace(/\[ch\]([^\[\]]+)\[\/ch\]|\[([^\[\]]+)\]/g, (full, a: string, b: string) => chord.test(a ?? b) ? ` ${a ?? b} ` : full);
    const tokens = text.trim().split(/\s+/);
    // Preserve handwritten notes instead of silently discarding them.
    if (tokens.some((token) => !chord.test(token) && !/^(?:[|:./%\-]+|[x×]\d+|N\.?C\.?)$/i.test(token))) {
      current.tokens.push({ text: text.trim(), kind: "note" });
    } else {
      current.tokens.push(...tokens.map((token) => ({ text: token, kind: chord.test(token) ? "chord" as const : "marker" as const })));
    }
  }
  if (current.title || current.tokens.length) sections.push(current);
  return sections;
}

export function extractChordSheet(input: string): string {
  const output: string[] = [];
  let foundChords = false;
  for (const raw of sheetLines(input)) {
    const line = raw.trim();
    if (!line) { if (output.length && output.at(-1) !== "") output.push(""); continue; }
    if (/^(?:\[)?(?:intro|verse|chorus|pre[ -]?chorus|bridge|outro|interlude|instrumental|solo|refrain|coda)(?:\s+\d+)?(?:\])?:?$/i.test(line)) {
      output.push(line); continue;
    }
    const inline = [...line.matchAll(/\[ch\]([^\[\]]+)\[\/ch\]|\[([^\[\]]+)\]/g)]
      .map((match) => match[1] ?? match[2]).filter((token) => chord.test(token));
    if (inline.length) { foundChords = true; output.push(inline.join(" ")); continue; }
    const tokens = line.split(/\s+/);
    if (tokens.some((token) => chord.test(token)) && tokens.every((token) => chord.test(token) || /^(?:[|:./%\-]+|[x×]\d+|N\.?C\.?)$/i.test(token))) { foundChords = true; output.push(tokens.join(" ")); }
  }
  return foundChords ? output.join("\n").trim() : "";
}
