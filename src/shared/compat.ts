export function findLast<T>(list: readonly T[], predicate: (value: T, index: number) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (predicate(list[i], i)) return list[i]
  return undefined
}

/** Keep the deadline alive through body decoding, and always dispose it after completion. */
export async function withTimeoutSignal<T>(milliseconds: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), milliseconds)
  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(timer)
  }
}
