/** Conservative extraction: keep chord-only lines, section names and marked inline chords.
 * Do not infer chords from words in lyric lines or collapse repeated chord changes.
 */
export function extractChordSheet(input: string): string {
  const chord = /^[A-G](?:#|b|♯|♭)?(?:(?:maj|min|dim|aug|sus|add|m|M|ø|°|Δ|\+|\d|[#b])|\([^\s()]+\))*(?:\/[A-G](?:#|b|♯|♭)?)?$/;
  const output: string[] = [];
  let foundChords = false;
  for (const raw of input.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { if (output.length && output.at(-1) !== "") output.push(""); continue; }
    if (/^(?:\[)?(?:intro|verse|chorus|pre[ -]?chorus|bridge|outro|interlude|instrumental|solo|refrain|coda)(?:\s+\d+)?(?:\])?:?$/i.test(line)) {
      output.push(line); continue;
    }
    const inline = [...line.matchAll(/\[ch\]([^\[\]]+)\[\/ch\]|\[([^\[\]]+)\]/g)]
      .map((match) => match[1] ?? match[2]).filter((token) => chord.test(token));
    if (inline.length) { foundChords = true; output.push(inline.join("  ")); continue; }
    const tokens = line.split(/\s+/);
    if (tokens.some((token) => chord.test(token)) && tokens.every((token) => chord.test(token) || /^(?:[|:./%\-]+|[x×]\d+|N\.?C\.?)$/i.test(token))) { foundChords = true; output.push(line); }
  }
  return foundChords ? output.join("\n").trim() : "";
}
