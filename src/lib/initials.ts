// One place that turns a display name into the 1–2 letters shown on a photo-less
// avatar disc. A multi-word name yields first+last initials ("Francis Cardin" →
// "FC", "Marie-Christine" → "MC") so two people who share a first name still read
// apart; a lone first name stays a single letter ("Francis" → "F") — the disc's
// colour is the tiebreaker when even the initials collide (two "Francis C.").
// Shared so the same rule holds wherever a face appears (Avatar, ToddlerView, …).
export function initialsFor(name?: string | null): string {
  const parts = (name ?? '').split(/[\s-]+/).filter(Boolean)
  const first = parts[0]
  if (first === undefined) return '?'
  // Every part is non-empty (the filter above), so charAt(0) is the same letter as [0].
  if (parts.length === 1) return first.charAt(0).toUpperCase()
  const last = parts[parts.length - 1] ?? first
  return (first.charAt(0) + last.charAt(0)).toUpperCase()
}
