/** An inventory card supplies its own action, independent of the save format. */
export interface BackpackItem {
  name: string
  url: string
  lines: string[]
  use(): void
}

/** Decoration inventory hook. Pages are one-based, with zero pages when empty. */
export function listDecorations(_page: number, _size: number): { list: BackpackItem[]; totalPage: number } {
  return { list: [], totalPage: 0 }
}
