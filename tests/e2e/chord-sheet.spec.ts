import { expect, test } from "@playwright/test";
import { extractChordSheet } from "../../src/lib/chord-sheet";
import { resolveLibraryDensity } from "../../src/lib/library-density";

test("keeps chord changes, repeated bars, slash chords, sections and accidentals", () => {
  const sheet = "[Verse 1]\r\n| Cmaj7 G/B | Am7 Dsus4 | x2\r\nSome sample words\r\n\r\n[Chorus]\r\nF#m7 B7 Em Em\r\nBbmaj7 C/E D7(#9)";
  expect(extractChordSheet(sheet)).toBe("[Verse 1]\n| Cmaj7 G/B | Am7 Dsus4 | x2\n\n[Chorus]\nF#m7 B7 Em Em\nBbmaj7 C/E D7(#9)");
});
test("extracts marked inline chords without keeping surrounding prose", () => {
  expect(extractChordSheet("[G]Example [D]words\n[ch]Am[/ch] text [ch]F[/ch] text")).toBe("G  D\nAm  F");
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
