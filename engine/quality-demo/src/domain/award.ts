export function award(points: number, valid: boolean): number {
  return valid && points > 0 ? points : 0
}
