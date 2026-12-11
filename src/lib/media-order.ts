export function oldestMediaFirst<T extends { created_at?: string }>(media: T[]): T[] {
  const time = (value?: string) => { const parsed = Date.parse(value ?? ""); return Number.isFinite(parsed) ? parsed : 0; };
  return [...media].sort((a, b) => time(a.created_at) - time(b.created_at));
}

export function adjacentMediaIndex(index: number, direction: -1 | 1, count: number): number {
  return count > 0 ? Math.max(0, Math.min(count - 1, index + direction)) : -1;
}
