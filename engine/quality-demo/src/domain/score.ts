export function score(distance: number): number {
  return distance <= 10 ? 100 : distance <= 20 ? 50 : 0
}
