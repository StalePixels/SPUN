# .nbnid

`.nbnid` is a NextZXOS dot command for the ZX Spectrum Next. It pairs the Next with a user's NBN:ID account and keeps a small key file on the SD card. Other programs read that file and use the key to prove which Next they run on.

The Next has no TLS, so pairing is a plain TCP protocol with an X25519 key exchange. The user approves it on a phone, from a QR code.

## Commands

| Command | What it does |
|---|---|
| `.nbnid` | Pairs when there is no key file. With one, shows the display name and the key ID |
| `.nbnid pair` | Pairs, and replaces the key file after success |
| `.nbnid remove` | Deletes the key file on this Next, after a y/n question |
| `.nbnid -v` | Shows the version |
| `.nbnid -h` | Shows the help |

BREAK stops a pairing at any time and saves nothing. When a pairing fails, the old key file stays as it was.

`.nbnid remove` does not tell the server, so the account still lists the key.

## Build

You need Docker and `make`. z88dk runs from its Docker image, `z88dk/z88dk:latest`. Run these in `src/client/nbnid`:

```
git submodule update --init
cp .env.example .env.nbnid
make
```

Fill in `.env.nbnid` before `make`. The dot command is `BUILD-nbnid/nbnid`; copy it to `/dot` on the SD card. `make NAME=<name>` reads `.env.<name>` and builds into `BUILD-<name>`.

`SERVER_KEY` is the server's public X25519 key, and it is built into the program. The Next trusts the server that holds the private half. A new server key needs a new build.

`.nbnid` and `.spun` build from the same `src/client/crypto`, `src/client/keyfile` and `src/client/pair`. The last has the pairing, its protocol, the connection and the screen. `.nbnid` needs nothing from `.spun`. The network code is NBNtools, in `src/vendor/NBNtools`.

## Protocol

Each side sends ASCII lines that end with LF. Hex is lower case. The Next connects after it has made its key, so the server's deadline does not cover that time.

| From | Line | Notes |
|---|---|---|
| Next | `PAIR <A>` | The Next's public key, 64 hex digits |
| Server | `QR <slug> <seconds> <size> <rows>` | See below |
| Server | `NONCE <nonce>` | After the user approves. 32 hex digits |
| Next | `SIGN <mac>` | 64 hex digits |
| Server | `OK <display>` | The Next writes the key file after this line |
| Server | `ERR <code>` | At any time, then the server closes. `Expired`, `Denied` or `Bad` |

In the `QR` line:

- `slug` is up to 4 Crockford base32 capitals. The server sends 4. The QR code holds `HTTPS://QR.XAL.IO/<slug>`, which is version 1-L.
- `seconds` is the time left to approve, 1 to 3600. The Next gives up a few seconds after it.
- `size` is the number of modules on a side: 21, 25, 29 or 33.
- `rows` is `size * ceil(size / 8)` bytes in hex, from the top row down. The most significant bit is the leftmost module, and 1 is dark. There is no quiet zone; the Next adds it.

The Next shows the QR code, the check code and the address to type. The phone shows the check code too. The user approves only when the codes are the same.

### Keys

`a` is the Next's private key and `S` is the server's public key. `|` joins bytes, and the strings have no terminator.

```
A     = X25519(a, 9)
K     = X25519(a, S)                                all zero: stop
key   = SHA-256("NBNID1 key" | K | A | S)           first 16 bytes
keyid = SHA-256("NBNID1 id" | key)                  first 8 bytes
check = SHA-256("NBNID1 check" | K | A | S)         first 30 bits, Crockford base32, XXX-XXX
mac   = HMAC-SHA256(key, "NBNID1 nbnid <nonce>")    the nonce in hex, as it arrived
```

## Key file

`C:/sys/nbnid.key` is text, with one `name=value` on each line, and LF line ends:

```
version=1
id=<16 hex digits>
key=<32 hex digits>
display=<text>
```

`display` is what the server sent after `OK`, cut to 64 bytes. It is only for a person to read, and `.nbnid` does not check it. `id` is what identifies the key.

Readers skip names that they do not know. Every program on the Next can read this file, and so can anyone who holds the SD card.

`.nbnid` writes `C:/sys/nbnid.tmp`, renames the old file to `C:/sys/nbnid.old`, renames the new file into place and deletes the old one. If the power fails between the two renames, the old key is in `nbnid.old`.

## Use the key in another program

`src/client/crypto` and `src/client/keyfile` have no screen or network code. A program that signs with the key needs `sha256`, `hmac` and `hex` from the first and `keyfile_read.c` from the second:

```c
struct keyfile file;
char text[KEYFILE_MAX + 1];
if(keyfile_read(&file, text) == KEYFILE_OK) hmac_sha256(mac, file.key, KEY_SIZE, text, length);
```

Put the program's own name in the text it signs, where `.nbnid` puts `nbnid`, so that a signature for one program is no use to another.

## Randomness

The private key is the SHA-256 of the frame counter, the ROM's random number seed, the R register, the raster line and the clock, read when the pairing starts.

## Tests

`make -j8 check-crypto` runs the RFC 7748, FIPS 180 and RFC 4231 vectors on `z88dk-ticks`.

`node test/mame.mjs` runs `.nbnid` in MAME through pinesy-harness, against `test/server.mjs`, a stand-in for the NBN:ID server. Name cases to run only those.
