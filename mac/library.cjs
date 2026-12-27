const fs = require('node:fs')
const { join } = require('node:path')
const limit = 2 * 1024 * 1024
function library(dir) {
  const target = join(dir, 'garage-v1.json')
  function read() {
    try {
      if (fs.statSync(target).size > limit) throw Error('File too large')
      return fs.readFileSync(target, 'utf8')
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }
  function write(expected, payload) {
    if (typeof payload !== 'string' || Buffer.byteLength(payload) > limit) return false
    try {
      const next = JSON.parse(payload)
      if (
        typeof next?.rev !== 'string' ||
        !Array.isArray(next.list) ||
        !Number.isInteger(next.current) ||
        !next.list[next.current]
      )
        return false
      const before = JSON.parse(read() ?? 'null')
      if ((before?.rev ?? null) !== expected) return false
      const temp = target + '.tmp'
      fs.writeFileSync(temp, payload, { mode: 0o600, flush: true })
      fs.renameSync(temp, target)
      return true
    } catch {
      return false
    }
  }
  return { read, write }
}
module.exports = { library }
