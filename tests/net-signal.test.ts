import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeSignal, SignalReader } from '../src/net.ts'
const nonce = '0123456789abcdef12345678'
const sdp =
  'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:123 1 udp 3 peer.local 123 typ host\r\n'
test('pairing data is bound to this room, exchange and direction', () => {
  const [qr] = encodeSignal(nonce, { type: 'offer', sdp })
  const reader = new SignalReader('offer')
  assert.deepEqual(reader.read(qr), { nonce, description: { type: 'offer', sdp } })
  assert.throws(() => new SignalReader('answer', nonce).read(qr))
  assert.throws(() => new SignalReader('offer', 'wrong').read(qr))
  assert.throws(() => reader.read('https://example.org/'))
  assert.throws(() => reader.read('x'.repeat(20000)))
})
test('split QR fragments can be scanned in any order, not mixed', () => {
  const text =
    sdp + Array.from({ length: 120 }, (_, i) => 'a=x:' + i + '-' + i ** 3 + '-' + i ** 5 + '\r\n').join('')
  const frames = encodeSignal(nonce, { type: 'answer', sdp: text })
  assert.ok(frames.length > 1)
  const reader = new SignalReader('answer', nonce)
  assert.equal(reader.read(frames[1]), undefined)
  assert.equal(reader.read(frames[1]), undefined)
  let result
  for (const qr of frames.filter((_, i) => i !== 1)) result = reader.read(qr)
  assert.equal(result?.description.sdp, text)
})
test('reject voice, video, relay and oversized signals', () => {
  for (const line of [
    'm=audio 9 test',
    'm=video 2 test',
    'a=candidate:3 1 udp 2 192.0.2.3 9 typ relay',
    'a=candidate:4 1 udp 3 peer.local 123 typ relay typ host',
    'a=x:' + '碼'.repeat(8800),
    'a=x:' + 'a'.repeat(30000),
  ]) {
    assert.throws(() => encodeSignal(nonce, { type: 'offer', sdp: sdp + line + '\r\n' }))
  }
})
test('a duplicate QR fragment must be identical and failed fragments cannot replace a valid one', () => {
  const text = sdp + Array.from({ length: 220 }, (_, i) => 'a=x:' + i + '-' + i ** 5 + '\r\n').join('')
  const frames = encodeSignal(nonce, { type: 'offer', sdp: text })
  const reader = new SignalReader('offer')
  reader.read(frames[0])
  const tail = frames[0].endsWith('a') ? 'b' : 'a'
  assert.throws(() => reader.read(frames[0].slice(0, -1) + tail))
  let result
  for (const frame of frames.slice(1)) result = reader.read(frame)
  assert.equal(result?.description.sdp, text)
})
