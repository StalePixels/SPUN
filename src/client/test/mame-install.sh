#!/bin/bash
# Runs the install and update tests of the .spun GUI in MAME through
# pinesy-harness, with dot/BUILD-test/spun from build.sh, against the test server
# in .env:
#   spun-install.scn.in  installs gui024 from its app page, to a directory
#                        picked in the NextZXOS browser, with progress
#   spun-install-page2.scn.in  installs an app from page 2 of the list
#   spun-update.scn.in   the update box at start: Ignore, then Update
#   spun-error.scn.in    an install that ends .spun with an error
#   spun-ramdisk.scn.in  the browser's pick of M:, the RAMdisk, is refused
#   spun-ramdisk-cat.scn.in  a catalogue entry in M:/, then in 0M:/, is refused
#   spun-ramdisk-start.scn.in  started on M:, the GUI updates an app in C:
# Needs the e2e users and the test app, so run make e2e in src/web once after
# a reset. Before the runs it adds the GUI test apps (src/web/e2e/gui-catalogue.mts),
# a zip for gui024's newest release (29 blocks, 8 files), one for the first app
# on page 2 of the list and one for gui023 with a file name NextZXOS cannot
# create to the e2e storage, and removes them
# after. Each run reaches the server through its own proxy (gui-test.py), whose log
# of commands must match, and four go at the same time. After the runs it reads /sys/spun.cat and the installed files from the SD
# images with hdfmonkey, and checks that BASIC's screen holds only what BASIC
# printed (ula-check.py), and the ULA during and after each box (gui-test.py
# ula). With SPUN_SNAPSHOTS=DIR it copies the snapshots for
# the report to DIR as p78-*.png.
# Exits with 1 if a run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
zips=()
cleanup() {
    local zip
    for zip in "${zips[@]:-}"; do [ -z "$zip" ] || rm -f "$zip"; done
    (cd "$web" && node e2e/gui-catalogue.mts remove) > /dev/null
}
server_up
(cd "$web" && node e2e/gui-catalogue.mts add)

# What the server has now: name=value lines for the shell
facts() {
    python3 - "$here" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$SPUN_TEST_APP" <<'PY'
import importlib.util, shlex, sys
here, host, port, app = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
spec = importlib.util.spec_from_file_location('g', f'{here}/gui-test.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
page2 = g.request(host, port, 'SPLIST 2')['apps'][0]['id']
print(f'PAGE2_ID={page2}')
for name, appid in (('APP', app), ('GUI', 'gui024'), ('BAD', 'gui023'), ('PAGE2', page2)):
    info = g.info(host, port, appid)
    serial, version, _ = info['releases'][0]
    print(f'{name}_USER={shlex.quote(info["username"])} {name}_TITLE={shlex.quote(info["title"])} '
          f'{name}_SERIAL={serial:04x} {name}_VERSION={shlex.quote(version)} '
          f'{name}_OLD={serial - 1:04x}')
print('STATUS=' + shlex.quote(g.status('SPLIST 1', g.request(host, port, 'SPLIST 1'))))
PY
}
eval "$(facts)"

# gui024's newest release gets a zip that takes several blocks and files, so
# that the progress line shows; gui023's has a name that NextZXOS refuses
gui_zip=$storage/public/$GUI_USER/gui024-$GUI_SERIAL.zip
bad_zip=$storage/public/$BAD_USER/gui023-$BAD_SERIAL.zip
page2_zip=$storage/public/$PAGE2_USER/$PAGE2_ID-$PAGE2_SERIAL.zip
mkdir -p "$(dirname "$gui_zip")" "$(dirname "$bad_zip")" "$(dirname "$page2_zip")"
zips=("$gui_zip" "$bad_zip" "$page2_zip")
python3 - "$gui_zip" "$bad_zip" "$page2_zip" <<'PY'
import random, sys, zipfile
noise = random.Random(78)
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('GUI024.TXT', 'gui024, for the install and update tests of the .spun GUI\n')
    for n in range(1, 8):
        z.writestr(f'DATA/PART{n}.BIN', bytes(noise.getrandbits(8) for _ in range(16384)))
with zipfile.ZipFile(sys.argv[2], 'w') as z:
    z.writestr('GOOD.TXT', 'gui023, for the error test of the .spun GUI\n')
    z.writestr('BAD*NAME.TXT', 'NextZXOS cannot create a file with this name\n')
with zipfile.ZipFile(sys.argv[3], 'w') as z:
    z.writestr('PAGE2.TXT', 'An app on page 2 of the list, for the install test of the .spun GUI\n')
PY
printf '%s %s 0.9 C:/APPS/\ngui024 %s 1.23 C:/APPS/\n' "$SPUN_TEST_APP" "$APP_OLD" "$GUI_OLD" > "$work/old.cat"


lines "gui024 $GUI_OLD 1.23 M:/" > "$work/ram.cat"
lines "gui024 $GUI_OLD 1.23 0M:/" > "$work/ram0.cat"
lines "gui024 $GUI_OLD 1.23 C:/APPS/" > "$work/start.cat"

# Every file of ZIP is in C:/APPS on the image of RUN, with the same bytes
installed() {
    local name
    for name in $(python3 -c 'import sys, zipfile; print(" ".join(n for n in zipfile.ZipFile(sys.argv[1]).namelist() if not n.endswith("/")))' "$2"); do
        card "$1" "/APPS/$name" "$2#$name"
    done
}
# BASIC printed on the first ROWS rows of its screen, and nothing else is there
basic_screen() { python3 "$here/ula-check.py" "$(run_dir "$1")/dump-ula-end.bin" "$2" || status=1; }
catalogue() { on_card "$1" /sys/spun.cat | sed '/^none$/d'; }
commands() { sed -En 's/^[0-9.]* (SP.*|GET .*)/\1/p' "$work/$1.log"; }

# start NAME SCENARIO CAT: a run with its own proxy. CAT is its spun.cat, old for no other
start() {
    serve "$1" python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/$1.log"
    expand "$2" -e "s|@APP@|$SPUN_TEST_APP|g" -e "s|@TITLE@|$GUI_TITLE|g" -e "s|@VERSION@|$GUI_VERSION|g" \
        -e "s|@STATUS@|$STATUS|g" -e "s|@PAGE2@|$PAGE2_ID|g" -e "s|@PAGE2TITLE@|$PAGE2_TITLE|g" \
        -e "s|@PAGE2VERSION@|$PAGE2_VERSION|g" -e "s|@PORT@|$port|" -e "s|@CAT@|$work/$3.cat|" -e "s|@RAMCAT@|$work/$3.cat|" > "$work/$1.scn"
    run_start "$1"
}

start spun-install spun-install old
start spun-install-page2 spun-install-page2 old
start spun-update spun-update old
start spun-error spun-error old
runs_end
start spun-ramdisk spun-ramdisk old
start spun-ramdisk-cat spun-ramdisk-cat ram
start spun-ramdisk-cat0 spun-ramdisk-cat ram0
start spun-ramdisk-start spun-ramdisk-start start
runs_end

info_app="SPINFO $SPUN_TEST_APP 1"
info_gui="SPINFO gui024 1"
get_app="GET $APP_USER/$SPUN_TEST_APP-$APP_SERIAL.zip"
get_gui="GET $GUI_USER/gui024-$GUI_SERIAL.zip"
# Each start of .spun first asks for its own latest release (self_update)
info_self="SPINFO spun 1"
info_page2="SPINFO $PAGE2_ID 1"
app_zip=$storage/public/$APP_USER/$SPUN_TEST_APP-$APP_SERIAL.zip
now_gui="gui024 $GUI_SERIAL $GUI_VERSION C:/APPS/"

# Install: the app page, install_check, the page after the browser, gui_install, the page after it
check "commands  install" "$(lines "$info_self" SPVARS "SPLIST 1" "$info_gui" "$info_gui" "$info_gui" "$info_gui" "$get_gui" "$info_gui")" "$(commands spun-install)"
check "spun.cat  install" "$now_gui" "$(catalogue spun-install)"
installed spun-install "$gui_zip"
basic_screen spun-install 3
run=$(run_dir spun-install)
echo "screen    BANKM (bit 3: the shadow screen) at start $(xxd -p "$run/dump-bankm-start.bin"), at the end $(xxd -p "$run/dump-bankm-end.bin")"
echo "screen    NextRegs at start: $(cat "$run/dump-start-regs.txt"); at the end: $(cat "$run/dump-end-regs.txt")"

# Install from page 2: every SPINFO asks for page 1, and the list comes back to page 2
check "commands  page 2" "$(lines "$info_self" SPVARS "SPLIST 1" "SPLIST 2" "$info_page2" "$info_page2" "$info_page2" "$info_page2" \
    "GET $PAGE2_USER/$PAGE2_ID-$PAGE2_SERIAL.zip" "$info_page2" "SPLIST 2")" "$(commands spun-install-page2)"
check "spun.cat  page 2" "$PAGE2_ID $PAGE2_SERIAL $PAGE2_VERSION C:/APPS/" "$(catalogue spun-install-page2)"
installed spun-install-page2 "$page2_zip"

# Update: the check at start, Ignore sends nothing more than SPLIST; the second
# start checks again, and Update installs both
check "commands  update" "$(lines "$info_self" "$info_app" "$info_gui" SPVARS "SPLIST 1" "$info_self" "$info_app" "$info_gui" SPVARS \
    "$info_app" "$get_app" "$info_gui" "$get_gui" "SPLIST 1")" "$(commands spun-update)"
check "spun.cat  update" "$(lines "$SPUN_TEST_APP $APP_SERIAL $APP_VERSION C:/APPS/" "$now_gui")" "$(catalogue spun-update)"
installed spun-update "$app_zip"
installed spun-update "$gui_zip"
basic_screen spun-update 2

# Error: the install ends .spun; BASIC's screen is back before the message
check "spun.cat  error" "" "$(catalogue spun-error)"
basic_screen spun-error 3

# A +3DOS drive: refused from the browser and from the catalogue; .spun ends
# with an error, and spun.cat stays as it was
check "spun.cat  ramdisk" "" "$(catalogue spun-ramdisk)"
check "spun.cat  ramdisk M:/" "$(cat "$work/ram.cat")" "$(catalogue spun-ramdisk-cat)"
check "spun.cat  ramdisk 0M:/" "$(cat "$work/ram0.cat")" "$(catalogue spun-ramdisk-cat0)"
for name in spun-ramdisk spun-ramdisk-cat spun-ramdisk-cat0; do basic_screen $name 3; done
check "spun.cat  ramdisk start" "$now_gui" "$(catalogue spun-ramdisk-start)"
installed spun-ramdisk-start "$gui_zip"
basic_screen spun-ramdisk-start 2

if [ -n "${SPUN_SNAPSHOTS:-}" ]; then
    mkdir -p "$SPUN_SNAPSHOTS"
    for name in install update error; do
        for shot in "$(run_dir spun-$name)"/snap/snap-*.png; do cp "$shot" "$SPUN_SNAPSHOTS/p78-$name-${shot##*/snap-}"; done
        cp "$(run_dir spun-$name)/montage.png" "$SPUN_SNAPSHOTS/p78-$name-montage.png"
    done
fi
suite_end
