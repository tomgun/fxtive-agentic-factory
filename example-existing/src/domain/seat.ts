export function available(free: number, reserved: number): number {
  return free > reserved ? free - reserved : 1
}
