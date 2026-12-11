import { expect, test } from "@playwright/test";
import { adjacentMediaIndex, oldestMediaFirst } from "../../src/lib/media-order";

test("oldest media comes first without mutating the supplied collection", () => {
  const rows = [{ id: 3, created_at: "2026-12-03T12:00:00Z" }, { id: 1, created_at: "2026-12-01T12:00:00Z" }, { id: 2, created_at: "2026-12-02T12:00:00Z" }];
  expect(oldestMediaFirst(rows).map((row) => row.id)).toEqual([1, 2, 3]);
  expect(rows.map((row) => row.id)).toEqual([3, 1, 2]);
});
test("media browsing stops at each end", () => {
  expect(adjacentMediaIndex(0, -1, 3)).toBe(0);
  expect(adjacentMediaIndex(2, 1, 3)).toBe(2);
  expect(adjacentMediaIndex(0, 1, 3)).toBe(1);
  expect(adjacentMediaIndex(2, -1, 3)).toBe(1);
  expect(adjacentMediaIndex(0, 1, 1)).toBe(0);
  expect(adjacentMediaIndex(0, 1, 0)).toBe(-1);
});
test("equal or missing upload dates keep their input order", () => {
  expect(oldestMediaFirst([{ id: 1, created_at: undefined }, { id: 2, created_at: undefined }]).map((row) => row.id)).toEqual([1, 2]);
});
