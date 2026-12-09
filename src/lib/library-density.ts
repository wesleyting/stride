export function resolveLibraryDensity(saved: string | null, mobile: boolean): "compact" | "detailed" {
  return saved === "compact" || saved === "detailed" ? saved : mobile ? "compact" : "detailed";
}
