// Runs .nbnid in MAME through pinesy-harness against server.mjs.
//   node test/mame.mjs [--jobs N] [--esp FIRMWARE] [CASE ...]
// It makes a server key, builds .nbnid with NAME=test for it, and gives each case its own port: the port
// text in a copy of the dot command is changed, so the cases can run at the same time.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url)).replace(/^\/Volumes\/McFiver\/u\//, '/u/')
const root = dirname(here)
const work = join(root, 'TMP-mame')
const HARNESS = process.env.PINESY_HARNESS ?? '/u/GIT/ZX/pinesy-harness'
const HDFMONKEY = process.env.HDFMONKEY ?? '/u/GIT/ZX/bin/hdfmonkey'
const IMAGES = '/u/GIT/ZX/pinesy-images/nbnid'
const PORT = 48130

const OLD = 'version=1\nid=0011223344556677\nkey=00112233445566778899aabbccddeeff\ndisplay=Old User\n'

const pairs = (more) => ({ command: '.nbnid pair', seconds: 56, old: OLD, ...more })
const CASES = {
  approve: pairs({ command: '.nbnid', old: undefined, then: ['.nbnid'], mode: 'approve', display: 'Test User' }),
  again: pairs({ mode: 'approve', display: 'Zoë & a name with spaces, longer than the space that .nbnid keeps for it on the card' }),
  nodisplay: pairs({ mode: 'approve', display: '' }),
  deny: pairs({ mode: 'deny', error: 'err_denied' }),
  expire: pairs({ mode: 'expire', error: 'err_expired' }),
  timeout: pairs({ mode: 'silent', serverSeconds: 5, seconds: 66, error: 'err_expired' }),
  drop: pairs({ mode: 'drop', error: 'err_lost' }),
  dropsign: pairs({ mode: 'dropsign', error: 'err_lost' }),
  badqr: pairs({ mode: 'badqr', error: 'err_bad_reply' }),
  refused: pairs({ error: 'err_failed_connection' }),
  breakmake: pairs({ mode: 'approve', breakAt: 'make', seconds: 28, error: 'err_cancelled' }),
  layer2: pairs({ setup: 'LAYER 2,1', breakAt: 'make', seconds: 28, error: 'err_cancelled' }),
  hires: pairs({ setup: 'LAYER 1,2', breakAt: 'make', seconds: 28, error: 'err_cancelled' }),
  // 192.0.2.1 is a documentation address: nothing answers, so the ESP keeps trying
  breakconnect: pairs({ host: '192.0.2.1', breakAt: 'connect', seconds: 58, error: 'err_cancelled' }),
  breakqr: pairs({ mode: 'silent', breakAt: 'qr', error: 'err_cancelled' }),
  show: { command: '.nbnid', then: ['.nbnid -v', '.nbnid -h'], old: OLD, seconds: 11, shows: ['User Old User', 'Key  0011223344556677', '.nbnid 0.', '-h            Help'] },
  bad: { command: '.nbnid', old: OLD.replace('key=00', 'key=0'), seconds: 11, error: 'err_bad_keyfile' },
  option: { command: '.nbnid what', old: OLD, seconds: 11, error: 'err_invalid_option' },
  removeno: { command: '.nbnid remove', keys: [[10, 'n']], old: OLD, seconds: 13, shows: ['Remove key? y/n'] },
  removeyes: { command: '.nbnid remove', keys: [[10, 'y']], old: OLD, seconds: 13, gone: true, shows: ['Removed'] },
  removenone: { command: '.nbnid remove', seconds: 11, gone: true, error: 'err_no_key' },
}

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { jobs: { type: 'string', default: '7' }, esp: { type: 'string', default: 'at11' } } })
const names = positionals.length ? positionals : Object.keys(CASES)

function run(command, args, log, env = {}) {
  const out = openSync(log, 'w')
  return spawn(command, args, { stdio: ['ignore', out, out], env: { ...process.env, ...env } })
}
const ended = (child) => new Promise((resolve) => child.once('exit', resolve))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function build() {
  mkdirSync(work, { recursive: true })
  const key = join(work, 'server.pem')
  if (!existsSync(key) || !existsSync(join(root, '.env.test'))) {
    const made = spawnSync('node', [join(here, 'server.mjs'), '--make-key', key], { encoding: 'utf8' })
    writeFileSync(join(root, '.env.test'), `SERVER=127.0.0.1\nPORT=${PORT}\nSERVER_KEY=${made.stdout.trim()}\nQR_HOST=QR.XAL.IO\n`)
  }
  const make = spawnSync('make', ['-j8', '-C', root, 'NAME=test'], { encoding: 'utf8' })
  if (make.status || /warning/i.test(make.stdout + make.stderr)) throw new Error(make.stdout + make.stderr)
}

function dotFor(port, host, file) {
  const dot = readFileSync(join(root, 'BUILD-test/nbnid'))
  const at = dot.indexOf(`${PORT}\0`)
  if (at < 0 || dot.indexOf(`${PORT}\0`, at + 1) >= 0) throw new Error('the port is not in the dot command once')
  dot.write(String(port), at)
  if (host) dot.write(host, dot.indexOf('127.0.0.1\0'))
  writeFileSync(file, dot)
}

const autostart = (c) => [
  'RUN AT 2: CLS: PRINT "BEFORE"', 'PAUSE 25', ...(c.setup ? [c.setup, 'PAUSE 25'] : []),
  'ON ERROR PAUSE 25:' + (c.setup ? 'LAYER 2,0: LAYER 0:' : '') + 'PRINT "TRAPPED": FOR i=0 TO 1 STEP 0: NEXT i',
  c.command, ...(c.then ?? []), 'PRINT "AFTER"', 'FOR i=0 TO 1 STEP 0: NEXT i',
]

function qrOnScreen(folder, rows, problems) {
  const screen = readFileSync(join(folder, 'qr.bin'))
  const pixel = (x, y) => (screen[((y & 0xc0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3)] >> (7 - (x & 7))) & 1
  const size = rows.length
  const module = 5
  const top = Math.floor((152 - module * size) / 2)
  const left = top + 52
  for (let y = top - 4 * module; y < top + (size + 4) * module; y++) {
    for (let x = left - 4 * module; x < left + (size + 4) * module; x++) {
      const row = rows[Math.floor((y - top) / module)]
      const want = Number(row?.[Math.floor((x - left) / module)] ?? 0)
      if (y >= 0 && pixel(x, y) !== want) return problems.push(`QR pixel ${x},${y} is not ${want}`)
    }
  }
  if (top < 4 * module) problems.push(`quiet zone ${top} pixels above the QR`)
  if (screen.subarray(6144).some((attribute) => attribute !== 0x78)) problems.push('an attribute is not black on white')
}

function judge(c, folder, image, events, log) {
  const problems = []
  const need = (ok, problem) => ok || problems.push(problem)
  const lines = log.split('\n').filter((line) => line.startsWith('nbnid: '))
    .map((line) => { const [, time, what, ...rest] = line.split(' '); return { time: Number(time), what, text: rest.join(' ') } })
  const texts = lines.filter((l) => l.what === 'screen').map((l) => l.text)
  const state = (what) => lines.find((l) => l.what === what)?.text
  const get = (path, to) => {
    const r = spawnSync(HDFMONKEY, ['get', image, path, join(folder, to)])
    return r.status === 0 && existsSync(join(folder, to)) ? readFileSync(join(folder, to), 'latin1') : undefined
  }
  const event = (name) => events.find((e) => e.event === name)
  const pair = event('pair')

  // NextZXOS fetches $0000 once when ON ERROR catches the error of a dot command
  const resets = readFileSync(join(folder, 'summary.txt'), 'latin1').split('\n').filter((line) => /^reset.*FAIL$/.test(line))
  need(resets.length <= (c.error ? 1 : 0) && !resets.some((line) => line.includes('machine reset')), `reset: ${resets}`)
  need(state('before') && state('before') === state('after'), `state: ${state('before')} -> ${state('after')}`)
  if (c.error) need(texts.some((t) => t.endsWith('TRAPPED')) && state('message') === c.error, `error: ${state('message')}`)
  else need(texts.some((t) => t.endsWith('AFTER')), 'no AFTER')
  for (const text of c.shows ?? []) need(texts.some((t) => t.includes(text)), `no "${text}" on screen`)

  const opened = lines.findIndex((l) => l.what === 'screen' && l.text.includes('BREAK Cancel'))
  if (c.setup) {
    const layers = lines.filter((l) => l.what === 'layers').map((l) => l.text)
    need(layers.length > 3 && layers.some((l, i) => i > 1 && l === layers[i - 2] && l !== layers[0]), `layers: ${layers.join(', ')}`)
  } else if (opened >= 0) {
    need(readFileSync(join(folder, 'before.bin')).equals(readFileSync(join(folder, 'restored.bin'))), 'the screen did not come back')
  }

  const paired = c.display !== undefined
  // get() reads the file as latin1
  const kept = Buffer.from(c.display ?? '').subarray(0, 64).toString('latin1')
  const file = get('/sys/nbnid.key', 'nbnid.key')
  const wanted = c.gone ? undefined : paired
    ? `version=1\nid=${pair?.id}\nkey=${pair?.key}\ndisplay=${kept}\n` : c.old
  need(file === wanted, `key file: ${JSON.stringify(file)}`)
  need(get('/sys/nbnid.tmp', 'tmp') === undefined, 'nbnid.tmp is there')
  need(get('/sys/nbnid.old', 'old') === undefined, 'nbnid.old is there')

  if (paired) {
    need(event('sign')?.right, 'wrong SIGN')
    need(texts.some((t) => t.includes(`Key  ${pair?.id}`)), 'the key is not shown')
  }
  if (c.breakAt === 'make') need(!event('connect'), 'it connected')
  if (c.breakAt === 'qr') need(event('close') && !event('sign'), 'the socket stayed open')
  if (pair && c.mode !== 'badqr') {
    need(texts.some((t) => t.includes(`QR.XAL.IO/${pair.slug}`) && t.includes(pair.check)), 'no address and check code')
    qrOnScreen(folder, pair.rows, problems)
  }
  return { problems, lines, speed: /Average speed: ([\d.]+%)/.exec(log)?.[1] }
}

async function test(name, index) {
  const c = CASES[name]
  const folder = join(work, name)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const port = PORT + 1 + index
  const dot = join(folder, 'dot')
  dotFor(port, c.host, dot)
  const scenario = [`put ${dot} /dot/NBNID`, ...autostart(c).map((line) => `autostart ${line}`),
    `seconds ${c.seconds}`, `timeout ${c.seconds + 60}`, 'keytiming 0.1 0.07', 'noreset 7.5', `mame -rs232_esp esp8266_at,bios=${options.esp}`]
  if (c.old) {
    writeFileSync(join(folder, 'old.key'), c.old)
    scenario.push(`put ${join(folder, 'old.key')} /sys/nbnid.key`)
  }
  for (const [time, text] of c.keys ?? []) scenario.push(`key ${time} ${text}`)
  writeFileSync(join(folder, `nbnid-${name}.scn`), scenario.join('\n') + '\n')

  const serverLog = join(folder, 'server.jsonl')
  let server
  if (c.mode) {
    server = run('node', [join(here, 'server.mjs'), '--key', join(work, 'server.pem'), '--port', port, '--mode', c.mode,
      '--display', c.display ?? 'Test User', '--seconds', c.serverSeconds ?? 300], serverLog)
    await sleep(500)
  }
  const harness = run('python3', [join(HARNESS, 'run.py'), join(folder, `nbnid-${name}.scn`), '--keep-image'], join(folder, 'harness.log'), {
    PINESY_HARNESS_RUNS: join(work, 'runs'), PINESY_HARNESS_IMAGES: IMAGES, PINESY_HARNESS_PROBE: join(here, 'probe.lua'),
    NBNID_MAP: join(root, 'TMP-test/nbnid.map'), NBNID_BREAK: c.breakAt ?? '',
  })
  await ended(harness)
  server?.kill()

  const latest = join(work, 'runs', `nbnid-${name}`, 'latest')
  for (const file of ['mame.log', 'summary.txt', 'qr.bin', 'before.bin', 'restored.bin', 'after.bin']) {
    if (existsSync(join(latest, file))) copyFileSync(join(latest, file), join(folder, file))
  }
  const events = c.mode ? readFileSync(serverLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []
  const result = judge(c, folder, join(latest, 'sd.img'), events, readFileSync(join(folder, 'mame.log'), 'latin1'))
  rmSync(join(IMAGES, `nbnid-${name}`), { recursive: true, force: true })
  rmSync(join(work, 'runs', `nbnid-${name}`), { recursive: true, force: true })
  console.log(`${result.problems.length ? 'FAIL' : 'ok  '} ${name}${result.speed ? ` (${result.speed})` : ''}`)
  for (const problem of result.problems) console.log(`       ${problem}`)
  for (const line of result.lines.filter((l) => l.what === 'steps' && l.text.startsWith('560'))) console.log(`       560 steps in ${line.text.split(' ').at(-1)} s`)
  return result.problems.length === 0
}

build()
const queue = names.map((name) => [name, Object.keys(CASES).indexOf(name)])
let failed = 0
await Promise.all(Array.from({ length: Number(options.jobs) }, async () => {
  for (let next; (next = queue.shift());) if (!(await test(...next))) failed++
}))
console.log(failed ? `${failed} FAILED` : 'PASSED')
process.exit(failed ? 1 : 0)
