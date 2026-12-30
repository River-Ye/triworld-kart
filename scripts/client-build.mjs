import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Peers compare this ID before joining. Git metadata is absent in Docker and ZIP
// downloads, and a documentation-only commit must not split the player pool.
export function clientBuild(root) {
  const sources = readdirSync(join(root, 'src'), { recursive: true })
    .filter((path) => path.endsWith('.ts'))
    .map((path) => 'src/' + path.replaceAll('\\', '/'))
    .sort()
  const hash = createHash('sha256')
  for (const file of ['package.json', 'package-lock.json', ...sources]) {
    const text = readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n')
    hash.update(file).update('\0').update(text).update('\0')
  }
  const digest = hash.digest('hex')
  // The already distributed 1.3.0 Mac app sends its original Git revision.
  if (digest === 'a8847e23aa0409e7945bd86b66689c395537192d599f8f5fdfed003636c479a2') return 'bb67cf02'
  return digest.slice(0, 8)
}
