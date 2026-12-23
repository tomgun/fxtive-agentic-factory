export type Room = Readonly<{
  capacity: number
  players: readonly string[]
  locked: boolean
}>

export type Decision = 'join' | 'full' | 'locked' | 'duplicate' | 'resume'

// Inputs are canonical and validated at the application boundary.
export function decide(room: Room, player: string): Decision {
  if (room.players.includes(player)) return 'duplicate'
  if (room.locked) return 'locked'
  if (room.players.length >= room.capacity) return 'full'
  return 'join'
}
