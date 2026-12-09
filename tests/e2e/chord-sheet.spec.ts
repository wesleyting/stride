import { expect, test } from "@playwright/test";
import { extractChordSheet, parseChordSections } from "../../src/lib/chord-sheet";
import { resolveLibraryDensity } from "../../src/lib/library-density";

test("keeps chord changes, repeated bars, slash chords, sections and accidentals", () => {
  const sheet = "[Verse 1]\r\n| Cmaj7 G/B | Am7 Dsus4 | x2\r\nSome sample words\r\n\r\n[Chorus]\r\nF#m7 B7 Em Em\r\nBbmaj7 C/E D7(#9)";
  expect(extractChordSheet(sheet)).toBe("[Verse 1]\n| Cmaj7 G/B | Am7 Dsus4 | x2\n\n[Chorus]\nF#m7 B7 Em Em\nBbmaj7 C/E D7(#9)");
});
test("extracts marked inline chords without keeping surrounding prose", () => {
  expect(extractChordSheet("[G]Example [D]words\n[ch]Am[/ch] text [ch]F[/ch] text")).toBe("G D\nAm F");
});

test("reflows widely spaced multiline outros into one section without losing repeats", () => {
  const sections = parseChordSections("[Outro]\nE7/B    Am7\n\nDmadd9   Fm\nC E7/B Am7\nDmadd9 Fm");
  expect(sections).toHaveLength(1);
  expect(sections[0].title).toBe("Outro");
  expect(sections[0].tokens.map((token) => token.text)).toEqual(["E7/B", "Am7", "Dmadd9", "Fm", "C", "E7/B", "Am7", "Dmadd9", "Fm"]);
  expect(sections[0].tokens.every((token) => token.kind === "chord")).toBe(true);
});

test("recognizes flattened sections and preserves bar and repeat markers", () => {
  const sections = parseChordSections("[Intro] C E7 Am   F G C   x2  [Verse 1] C E7 Am [Chorus] | C G | Am F [Chorus] C G");
  expect(sections.map((section) => section.title)).toEqual(["Intro", "Verse 1", "Chorus", "Chorus"]);
  expect(sections[0].tokens.at(-1)).toEqual({ text: "x2", kind: "marker" });
  expect(sections[2].tokens[0]).toEqual({ text: "|", kind: "marker" });
});

test("cleanup normalizes lyric spacing and accepts flattened section headings", () => {
  expect(extractChordSheet("[Intro] C     E7\tAm [Outro] Dmadd9    Fm")).toBe("[Intro]\nC E7 Am\n[Outro]\nDmadd9 Fm");
});

test("display preserves notes and bracketed chords without treating notes as tiles", () => {
  expect(parseChordSections("Verse 2:\nPlay softly\n[G] [D/F#]")[0]).toEqual({ title: "Verse 2", tokens: [
    { text: "Play softly", kind: "note" }, { text: "G", kind: "chord" }, { text: "D/F#", kind: "chord" },
  ] });
});
test("does not guess chords from lyrics, URLs or section headings alone", () => {
  expect(extractChordSheet("A simple example\nGo to https://example.com\n[Verse]\n[Chorus]")).toBe("");
  expect(extractChordSheet("")).toBe("");
});
test("phone defaults to compact while respecting explicit choices", () => {
  expect(resolveLibraryDensity(null, true)).toBe("compact");
  expect(resolveLibraryDensity(null, false)).toBe("detailed");
  expect(resolveLibraryDensity("detailed", true)).toBe("detailed");
  expect(resolveLibraryDensity("compact", false)).toBe("compact");
  expect(resolveLibraryDensity("invalid", true)).toBe("compact");
});
