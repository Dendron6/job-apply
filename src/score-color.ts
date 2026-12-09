export function scoreColor(score: number): string {
  const value = Math.min(100, Math.max(0, score));
  if (value >= 75) return "hsl(136 52% 38%)";
  if (value <= 50) return "hsl(4 72% 46%)";
  const hue = Math.round(4 + ((value - 50) / 25) * 42);
  return `hsl(${hue} 74% 46%)`;
}
