// A version 1-L QR code of 1 to 25 alphanumeric characters: 21 rows of 0 and 1.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const SIZE = 21
const DATA = 19
const ECC = 7

const exp = []
const log = []
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x
  log[x] = i
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0)
}
const multiply = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0)

function errorCorrection(data) {
  let generator = [1]
  for (let i = 0; i < ECC; i++) {
    const next = new Array(generator.length + 1).fill(0)
    generator.forEach((g, j) => {
      next[j] ^= g
      next[j + 1] ^= multiply(g, exp[i])
    })
    generator = next
  }
  const rest = [...data, ...new Array(ECC).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const by = rest[i]
    generator.forEach((g, j) => { rest[i + j] ^= multiply(g, by) })
  }
  return rest.slice(data.length)
}

function codewords(text) {
  if (text.length > 25 || [...text].some((c) => !ALPHABET.includes(c))) throw new Error(`not a 1-L text: ${text}`)
  let bits = '0010' + text.length.toString(2).padStart(9, '0')
  for (let i = 0; i < text.length; i += 2) {
    const first = ALPHABET.indexOf(text[i])
    bits += i + 1 < text.length
      ? (first * 45 + ALPHABET.indexOf(text[i + 1])).toString(2).padStart(11, '0')
      : first.toString(2).padStart(6, '0')
  }
  bits += '0'.repeat(Math.min(4, DATA * 8 - bits.length))
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0')
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2))
  for (let pad = 0xec; data.length < DATA; pad ^= 0xec ^ 0x11) data.push(pad)
  return [...data, ...errorCorrection(data)]
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function formatBits(mask) {
  const data = (0b01 << 3) | mask
  let rest = data << 10
  for (let i = 14; i >= 10; i--) if (rest & (1 << i)) rest ^= 0x537 << (i - 10)
  return ((data << 10) | rest) ^ 0x5412
}

function build(words, mask) {
  const grid = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null))
  const finder = (top, left) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (!(top + r in grid) || left + c < 0 || left + c >= SIZE) continue
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3))
      grid[top + r][left + c] = ring !== 2 && ring < 4 ? 1 : 0
    }
  }
  finder(0, 0)
  finder(0, SIZE - 7)
  finder(SIZE - 7, 0)
  for (let i = 8; i < SIZE - 8; i++) grid[6][i] = grid[i][6] = i % 2 ? 0 : 1

  const format = formatBits(mask)
  const bit = (i) => (format >> i) & 1
  for (let i = 0; i < 8; i++) grid[8][SIZE - 1 - i] = bit(i)
  for (let i = 8; i < 15; i++) grid[SIZE - 15 + i][8] = bit(i)
  for (let i = 0; i < 6; i++) grid[i][8] = bit(i)
  grid[7][8] = bit(6)
  grid[8][8] = bit(7)
  grid[8][7] = bit(8)
  for (let i = 9; i < 15; i++) grid[8][14 - i] = bit(i)
  grid[SIZE - 8][8] = 1

  const stream = words.map((w) => w.toString(2).padStart(8, '0')).join('')
  let at = 0
  for (let right = SIZE - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--
    for (let i = 0; i < SIZE; i++) {
      const r = up ? SIZE - 1 - i : i
      for (const c of [right, right - 1]) {
        if (grid[r][c] === null) grid[r][c] = Number(stream[at++] ?? 0) ^ (MASKS[mask](r, c) ? 1 : 0)
      }
    }
  }
  return grid
}

function penalty(grid) {
  let score = 0
  const lines = [...grid, ...grid[0].map((_, c) => grid.map((row) => row[c]))].map((line) => line.join(''))
  for (const line of lines) {
    for (const run of line.match(/0+|1+/g)) if (run.length >= 5) score += run.length - 2
    score += 40 * (line.match(/(?=10111010000|00001011101)/g)?.length ?? 0)
  }
  for (let r = 0; r < SIZE - 1; r++) for (let c = 0; c < SIZE - 1; c++) {
    if (new Set([grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1]]).size === 1) score += 3
  }
  const dark = grid.flat().filter(Boolean).length / SIZE ** 2
  return score + 10 * Math.floor(Math.abs(dark * 100 - 50) / 5)
}

export function qrRows(text) {
  const words = codewords(text)
  return MASKS.map((_, mask) => build(words, mask)).sort((a, b) => penalty(a) - penalty(b))[0]
}

export function rowsHex(grid) {
  return grid.map((row) => row.join('').padEnd(24, '0').match(/.{8}/g)
    .map((b) => parseInt(b, 2).toString(16).padStart(2, '0')).join('')).join('')
}
