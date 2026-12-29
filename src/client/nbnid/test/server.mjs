// A stand-in for NBN:ID's pairing server.
//   node server.mjs --make-key KEYFILE           writes a new X25519 private key, prints the public key in hex
//   node server.mjs --key KEYFILE --port PORT --mode MODE [--release FILE] [--seconds N] [--display TEXT]
// PORT 0 takes a free port; the event "listening" has it. MODE is what happens after the QR line, when FILE is there: approve, deny, expire, drop, silent,
// badqr (at once: a QR line with a wrong size) or dropsign (the link drops after SIGN).
// Each line of its output is one JSON event.
import { createHash, createHmac, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, randomBytes, randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { parseArgs } from 'node:util'
import { qrRows, rowsHex } from './qr.mjs'

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const { values: options } = parseArgs({ options: {
  'make-key': { type: 'string' }, key: { type: 'string' }, port: { type: 'string', default: '48130' },
  mode: { type: 'string', default: 'approve' }, release: { type: 'string' },
  seconds: { type: 'string', default: '300' }, display: { type: 'string', default: 'Test User' },
} })

const rawPublic = (key) => key.export({ format: 'der', type: 'spki' }).subarray(-32)

if (options['make-key']) {
  const { privateKey, publicKey } = generateKeyPairSync('x25519')
  writeFileSync(options['make-key'], privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 })
  console.log(rawPublic(publicKey).toString('hex'))
  process.exit(0)
}

const serverKey = createPrivateKey(readFileSync(options.key))
const S = rawPublic(createPublicKey(serverKey))
const say = (event, fields = {}) => console.log(JSON.stringify({ event, ...fields }))
const sha = (...parts) => createHash('sha256').update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest()

function derive(A) {
  const spki = Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), A])
  const K = diffieHellman({ privateKey: serverKey, publicKey: createPublicKey({ key: spki, format: 'der', type: 'spki' }) })
  const key = sha('NBNID1 key', K, A, S).subarray(0, 16)
  const bits = sha('NBNID1 check', K, A, S).readUInt32BE(0) >>> 2
  const check = [25, 20, 15, 10, 5, 0].map((n) => CROCKFORD[(bits >>> n) & 31]).join('')
  return { key, id: sha('NBNID1 id', key).subarray(0, 8), check: `${check.slice(0, 3)}-${check.slice(3)}` }
}

const server = createServer((socket) => {
  let text = ''
  let pairing
  let nonce
  const timers = []
  const send = (line) => {
    say('send', { line })
    socket.write(`${line}\n`)
  }
  const fail = (code) => {
    send(`ERR ${code}`)
    socket.end()
  }
  const approve = () => {
    nonce = randomBytes(16).toString('hex')
    send(`NONCE ${nonce}`)
  }
  const after = {
    approve, dropsign: approve, silent: () => {},
    deny: () => fail('Denied'), expire: () => fail('Expired'), drop: () => socket.destroy(),
  }

  function take(line) {
    say('line', { line })
    const pair = /^PAIR ([0-9a-f]{64})$/.exec(line)
    if (pair && !pairing) {
      pairing = derive(Buffer.from(pair[1], 'hex'))
      const slug = Array.from({ length: 4 }, () => CROCKFORD[randomInt(32)]).join('')
      const grid = qrRows(`HTTPS://QR.XAL.IO/${slug}`)
      say('pair', { slug, key: pairing.key.toString('hex'), id: pairing.id.toString('hex'), check: pairing.check,
        rows: grid.map((row) => row.join('')) })
      if (options.mode === 'badqr') return send(`QR ${slug} ${options.seconds} 22 ${rowsHex(grid)}`)
      send(`QR ${slug} ${options.seconds} 21 ${rowsHex(grid)}`)
      const timer = setInterval(() => {
        if (options.release && !existsSync(options.release)) return
        clearInterval(timer)
        after[options.mode]()
      }, 20)
      return timers.push(timer)
    }
    const sign = /^SIGN ([0-9a-f]{64})$/.exec(line)
    if (sign && nonce) {
      const right = createHmac('sha256', pairing.key).update(`NBNID1 nbnid ${nonce}`).digest('hex') === sign[1]
      say('sign', { right })
      nonce = undefined
      if (options.mode === 'dropsign') return socket.destroy()
      if (!right) return fail('Bad')
      send(options.display ? `OK ${options.display}` : 'OK')
      return socket.end()
    }
    fail('Bad')
  }

  say('connect')
  socket.on('data', (data) => {
    text += data.toString('latin1')
    if (text.length > 512) return socket.destroy()
    for (let end; (end = text.indexOf('\n')) !== -1;) {
      const line = text.slice(0, end)
      text = text.slice(end + 1)
      take(line)
    }
  })
  socket.on('error', (error) => say('error', { code: error.code }))
  socket.on('close', () => {
    timers.forEach(clearInterval)
    say('close')
  })
}).listen(Number(options.port), '127.0.0.1', () => say('listening', { mode: options.mode, port: server.address().port }))
