#!/bin/bash
# Runs spun-app.scn.in, the test of the GUI's app page, in MAME through
# pinesy-harness, with dot/BUILD-test/spun from build.sh, against the test server
# in .env. Needs the e2e users, so run make e2e in src/web once after a reset.
# Before the run it adds the GUI test apps and the screenshots of gui024 and
# gui022 to the e2e
# database and storage (src/web/e2e/gui-catalogue.mts, gui-screenshots.mts)
# and removes them after it. The GUI reaches the server through gui-test.py's
# proxy, whose log of commands must match the scenario. With SPUN_SNAPSHOTS=DIR
# it copies the run's snapshots for the report to DIR as p77-*.png.
# Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { (cd "$web" && pnpm exec tsx e2e/gui-screenshots.mts remove; node e2e/gui-catalogue.mts remove) > /dev/null; }
server_up
(cd "$web" && node e2e/gui-catalogue.mts add && pnpm exec tsx e2e/gui-screenshots.mts add)

serve proxy python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/commands.log"
expand spun-app -e "s|@PORT@|$port|" > "$work/spun-app.scn"
play spun-app
gui_test layer2 "$work/spun-app.scn" "$run" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$storage/public" || status=1

# After .spun, NextZXOS has its Layer 2 back as it was: the palette, the
# registers and the RAM of its Layer 2 bank
for part in pal.bin regs.txt ram.bin; do
    if cmp -s "$run/dump-before-$part" "$run/dump-after-$part"; then
        echo "layer2    NextZXOS's $part the same after .spun MATCH"
    else
        echo "layer2    NextZXOS's $part the same after .spun DIFFERENT"
        status=1
    fi
done
cat "$run/dump-before-regs.txt"

# And its tile area of bank 5: the tilemap, and the tile definitions 32-255
# ($5D00-$63FF) up to VARS. From VARS on are BASIC's variables, workspace and
# free memory, which the BASIC program after .spun changes itself
if cmp -s "$run/dump-map-before.bin" "$run/dump-map-after.bin"; then
    echo "bank5     NextZXOS's tilemap area \$6C00-\$7FFF the same after .spun MATCH"
else
    echo "bank5     NextZXOS's tilemap area \$6C00-\$7FFF the same after .spun DIFFERENT"
    status=1
fi
python3 - "$run" <<'PY' || status=1
import sys
run = sys.argv[1]
def read(name):
    return open(f'{run}/dump-{name}.bin', 'rb').read()
def word(sysvars, address):
    return int.from_bytes(sysvars[address - 0x5C4B:address - 0x5C4B + 2], 'little')
before, after = read('tiles-before'), read('tiles-after')
vars_ = min(word(read('sysvars-before'), 0x5C4B), word(read('sysvars-after'), 0x5C4B))
low = max(vars_ - 0x5CF0, 0)
same = before[:low] == after[:low]
print(f'bank5     NextZXOS\'s tile definition area $5CF0-${vars_ - 1:04X} (up to VARS) the same after .spun '
      f'{"MATCH" if same else "DIFFERENT"}')
sys.exit(0 if same else 1)
PY

# The self-update's SPINFO comes first.
# Each page is asked for when it is shown. Thumbnails come only for the slots
# that SPINFO lists, and not again after a changelog; gui023 gets none. The
# clicks on gui022's scrollbar send nothing
thumbs=$(printf 'GET <user>/thumb/gui024/%s\n' 1 2 3 5)
all=$(printf 'GET <user>/thumb/gui022/%s\n' 1 2 3 4 5)
want=$(printf '%s\n' "SPINFO spun 1" SPVARS "SPLIST 1" "SPINFO gui024 1" "$thumbs" "SPCLOG gui024 3" "SPINFO gui024 1" \
    "GET <user>/nxi/gui024/1" "SPINFO gui024 1" "$thumbs" "GET <user>/nxi/gui024/2" "SPINFO gui024 1" "$thumbs" \
    "SPCLOG gui024 2" "SPINFO gui024 1" "SPLIST 1" "SPINFO gui023 1" "SPLIST 1" "SPINFO gui022 1" "$all" \
    "SPCLOG gui022 10" "SPINFO gui022 1" "SPLIST 1")
got=$(sed -En 's/^[0-9.]* (SP.*|GET .*)/\1/p' "$work/commands.log" | sed 's|^GET [^/]*/|GET <user>/|')
echo "commands sent: $(printf '%s' "$got" | tr '\n' ',')"
if [ "$got" != "$want" ]; then
    echo "FAIL: the commands should be: $(printf '%s' "$want" | tr '\n' ',')"
    status=1
fi

if [ -n "${SPUN_SNAPSHOTS:-}" ]; then
    mkdir -p "$SPUN_SNAPSHOTS"
    for shot in "$run"/snap/snap-*.png; do cp "$shot" "$SPUN_SNAPSHOTS/p77-${shot##*/snap-}"; done
    cp "$run/montage.png" "$SPUN_SNAPSHOTS/p77-montage.png"
fi
suite_end
