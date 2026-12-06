/** Pet assets use this size before screen-specific scaling, in CSS pixels. */
export function petSizeFor(level: number, viewport: { width: number; height: number }, touch: boolean): number {
  const original = 144 + 2 * Math.min(level, 10)
  return original * (touch ? Math.min(viewport.width, viewport.height) / 360 : viewport.width / 1920)
}

export function toolbarScaleFor(size: number, fit: number, touch: boolean): number {
  return touch ? Math.min(size / 150, fit) : 1
}
