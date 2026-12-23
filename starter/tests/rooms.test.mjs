import { test } from 'node:test'
import assert from 'node:assert/strict'
import cases from './rooms.json' with { type: 'json' }
import { decide } from '../src/domain/join.ts'

for (const { player, expected, ...room } of cases) {
  test(JSON.stringify({ room, player }), () => {
    Object.freeze(room.players)
    assert.equal(decide(Object.freeze(room), player), expected)
  })
}
