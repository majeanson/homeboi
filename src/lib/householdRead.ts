import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

// THE one-shot read behind a Réglages editor that owns its own copy of a household
// setting (cars, reserve spots, aisle order, meals). It reads once on mount, NOT off the
// HOUSEHOLD_KEY poll, so nothing re-seeds the field someone is typing in.
//
// Each of those editors used to fall back to its built-in defaults when this read failed,
// stay editable, and then PATCH the whole list over what the household had saved
// (2026-12-27). So the defaults belong in `seed`, which only runs on a real answer; until
// then the return value goes to `loadStateOf` (components/Fallback.tsx), which shows the
// wait or « Réessayer ».
export interface HouseholdRead {
  data: true | undefined
  isError: boolean
  refetch: () => void
}

export function useHouseholdRead<T>(seed: (answer: T) => void): HouseholdRead {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const seedRef = useRef(seed)
  seedRef.current = seed

  // Returns its own cancel: an answer nobody waits for any more must not seed.
  const read = useCallback(() => {
    let live = true
    setState('loading')
    api<T>('household').then(
      (r) => {
        if (!live) return
        seedRef.current(r)
        setState('ok')
      },
      () => {
        if (live) setState('failed')
      },
    )
    return () => {
      live = false
    }
  }, [])
  useEffect(() => read(), [read])

  // « Réessayer » only shows once the last read has failed, so two never run at once.
  return { data: state === 'ok' ? true : undefined, isError: state === 'failed', refetch: read }
}
