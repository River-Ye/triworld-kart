import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PadAudio } from '../src/pad-audio.ts'

test('a phone receives only its seat, pauses, drops stale races and finishes once', () => {
  const log: unknown[] = []
  const pad = new PadAudio({
    drive: (frame, speed) => log.push([frame, speed]),
    cues: (items) => log.push(...items),
    stop: () => log.push('stop'),
    coast: () => log.push('coast'),
    beep: (hz) => log.push(hz),
  })
  const msg = {
    k: 'audio',
    round: 1,
    frame: 50,
    speed: 8,
    paused: false,
    done: false,
    audio: [
      [50, 'hit', 1],
      [50, 'shield', 2],
    ],
  }
  for (const bad of [
    { round: -1 },
    { speed: Infinity },
    { speed: -10 },
    { frame: 1e11 },
    { paused: 5 },
    { done: 'yes' },
    { k: 'ping' },
    { round: 99, done: true, audio: [[50, 'bogus', 1]] },
  ])
    assert.equal(pad.receive({ ...msg, ...bad }), false)
  assert.equal(pad.receive(msg), true)
  pad.receive({ ...msg, paused: true })
  pad.receive(msg)
  pad.receive({ ...msg, frame: 49 })
  const end = { ...msg, frame: 60, done: true, audio: [[60, 'hit', 1]] }
  pad.receive(end)
  pad.receive(end)
  pad.receive({ ...msg, round: 2, frame: 1, audio: [] })
  pad.receive(end)
  assert.deepEqual(log, ['hit', [50, 8], 'stop', [50, 8], 'hit', 'coast', 950, [1, 8]])
})
