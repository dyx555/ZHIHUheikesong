import { withTimeoutSignal } from './compat'
import type { Fetch, Release } from './ipc'

const API = 'https://api.github.com/repos/dyx555/ZHIHUheikesong/releases/latest'

interface Reply {
  tag_name: string
  html_url: string
}

/** Rejects while offline or when GitHub cannot provide a release. */
export async function latestRelease(fetch: Fetch): Promise<Release> {
  return withTimeoutSignal(20_000, async (signal) => {
    const r = await fetch(API, { signal })
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 100)}`)
    const d = (await r.json()) as Reply
    return { version: d.tag_name.replace(/^v/, ''), url: d.html_url }
  })
}
