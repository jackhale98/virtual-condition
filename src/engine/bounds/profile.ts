/** The stated value is the full width of the zone. It is split equally unless the frame has a U. */
export function profileZone({ value, unequal }: { value: number; unequal?: number | undefined }): { outside: number; inside: number } {
  const outside = unequal ?? value / 2
  return { outside, inside: value - outside }
}
