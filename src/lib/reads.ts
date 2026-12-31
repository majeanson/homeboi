import type { LoadStateQuery } from '../components/Fallback'

// Several reads behind ONE wait and ONE « Réessayer », for a surface that pools them (the ⚡
// suggestions, Recherche). Still waiting while any of them is; failed once every read has
// settled and some hold no data; `refetch` asks again only for those.
export function allReads(reads: readonly LoadStateQuery[]): LoadStateQuery {
  const missing = reads.filter((q) => q.data === undefined)
  const failed = missing.filter((q) => q.isError)
  return {
    data: missing.length === 0 ? true : undefined,
    isError: failed.length > 0 && failed.length === missing.length,
    refetch: () => failed.forEach((q) => void q.refetch()),
  }
}
