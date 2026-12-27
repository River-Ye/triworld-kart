import { execFileSync } from 'node:child_process'
import { access, cp, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { packager } from '@electron/packager'

const root = resolve(import.meta.dirname, '..')
const release = join(root, 'release')
const productName = 'Triworld Kart'
const readJSON = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))

async function stageRuntime(target) {
  const { name, version, description, author } = await readJSON('package.json')
  const { version: wsVersion } = await readJSON('node_modules/ws/package.json')
  await mkdir(target)
  const runtime = {
    name,
    version,
    description,
    author,
    productName,
    main: 'mac/main.cjs',
    dependencies: { ws: wsVersion },
  }
  await writeFile(join(target, 'package.json'), JSON.stringify(runtime, null, 2))
  const filter = async (source) => {
    const name = basename(source)
    if (name.startsWith('.') || name.endsWith('.map')) return false
    if ((await lstat(source)).isSymbolicLink()) throw Error('不允許封裝符號連結 ' + source)
    return true
  }
  const files = [
    'dist',
    'mac/main.cjs',
    'mac/library.cjs',
    'mac/preload.cjs',
    'mac/server.cjs',
    ...['lib', 'index.js', 'package.json', 'LICENSE'].map((file) => 'node_modules/ws/' + file),
  ]
  for (const path of files) await cp(join(root, path), join(target, path), { recursive: true, filter })
  await access(join(target, 'dist/index.html'))
}

// Use the game's vector mark at both standard and Retina sizes.
async function makeIcon(work) {
  const set = join(work, 'wheel.iconset')
  const icon = join(work, 'wheel.icns')
  const svg = join(root, 'public/wheel.svg')
  await mkdir(set)
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const pixels = String(size * scale)
      const png = join(set, 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png')
      execFileSync('/usr/bin/sips', ['-s', 'format', 'png', '-z', pixels, pixels, svg, '--out', png])
    }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', icon])
  return icon
}

if (process.platform !== 'darwin') throw Error('請在 macOS 上執行 npm run mac。')
await mkdir(release, { recursive: true })
if ((await lstat(release)).isSymbolicLink()) throw Error('release 不可為符號連結。')
const work = await mkdtemp(join(release, '.mac-stage-'))
try {
  const dir = join(work, 'runtime')
  await stageRuntime(dir)
  const { version: electronVersion } = await readJSON('node_modules/electron/package.json')
  const icon = await makeIcon(work).catch((error) => {
    console.warn('無法轉換遊戲圖示，將使用預設圖示。', error.message)
    return undefined
  })
  const [output] = await packager({
    dir,
    name: productName,
    appBundleId: 'io.github.river-ye.triworld-kart',
    appCategoryType: 'public.app-category.racing-games',
    platform: 'darwin',
    arch: 'arm64',
    electronVersion,
    out: release,
    overwrite: true,
    asar: true,
    prune: false,
    icon,
    extendInfo: {
      NSCameraUsageDescription: '按下「開啟相機掃碼」後，僅在本機辨識遊戲配對碼。',
      NSLocalNetworkUsageDescription: '與同一個 Wi-Fi 的玩家和手機手把建立連線。',
    },
  })
  const bundle = join(output, productName + '.app')
  await access(join(bundle, 'Contents', 'Resources', 'app.asar'))
  // Local ad hoc signing only. No Apple ID, signing certificate or notarization.
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', bundle], {
    stdio: 'inherit',
  })
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' })
  console.log('Mac 版已完成本機簽署與驗證：' + bundle)
} finally {
  await rm(work, { recursive: true, force: true })
}
