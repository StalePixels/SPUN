#!/usr/bin/env python3
"""restart_patch.py MAP DOTN: writes the restart's address table into the dotn.
Stops the build when the crt's exit code is not what the restart expects."""
import re, sys

mapfile, dotn = sys.argv[1:]
want = {'error_crt', '__return_status', '__command_line', '_restart_patch', '_restart_line'}
found = {}
for line in open(mapfile):
    m = re.match(r'(\w+)\s+= \$([0-9A-F]+) ; addr,', line)
    if m and m[1] in want:
        if m[1] in found:
            sys.exit(f'{mapfile}: more than one {m[1]}')
        found[m[1]] = int(m[2], 16)
if want - set(found):
    sys.exit(f'{mapfile}: no {", ".join(sorted(want - set(found)))}')
for name, at in found.items():
    if not 0x2000 <= at < 0x4000:
        sys.exit(f'{name} is at ${at:04X}, not in the first 8K')

data = bytearray(open(dotn, 'rb').read())
word = lambda n: n.to_bytes(2, 'little')
# error_crt: LD SP,(__sp) / POP HL / EXX / POP IY / LD HL,(__return_status)
site = found['error_crt'] + 8
code = data[site - 0x2000 - 4:site - 0x2000 + 3]
if code != b'\xe1\xd9\xfd\xe1\x2a' + word(found['__return_status']):
    sys.exit(f'the exit code at ${site:04X} is {code.hex(" ")}: z88dk changed, see restart.asm')
if data[:4] != b'\xed\x43' + word(found['__command_line']):
    sys.exit(f'the startup code is {data[:4].hex(" ")}, not LD (__command_line),BC')
for name, value in (('_restart_patch', site), ('_restart_line', found['__command_line'])):
    at = found[name] - 0x2000
    if data[at:at + 2] != b'\0\0':
        sys.exit(f'{name} is not empty')
    data[at:at + 2] = word(value)
open(dotn, 'wb').write(data)
print(f'restart: patch ${site:04X}, command line ${found["__command_line"]:04X}')
