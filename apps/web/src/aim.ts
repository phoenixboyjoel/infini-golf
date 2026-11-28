/** Screen-space power stays predictable across cameras and zoom levels. */
export function dragPower(distance: number, width: number, height: number): number {
  const fullPull = Math.min(112, Math.max(72, Math.min(width, height) * .224));
  return Math.min(1, Math.max(0, (distance - 6) / fullPull));
}

export function powerColor(power: number): string {
  if (power <= .75) return '#f2d67b';
  const warning = Math.min(1, (power - .75) / .25);
  return `rgb(${Math.round(244 - 20 * warning)}, ${Math.round(161 - 109 * warning)}, ${Math.round(68 - 12 * warning)})`;
}
