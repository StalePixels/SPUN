#!/bin/bash
# Runs the tests of .spun's restart after it updates itself, in MAME through
# pinesy-harness, with dot/BUILD-test/spun from build.sh as /dot/SPUN and an
# older serial of it in spun.cat, against the test server in .env:
#   spun-restart.scn.in        find with a quoted text: .spun updates, and the
#                              new .spun does the find
#   spun-restart-gui.scn.in    no command: the new .spun opens the browser
#   spun-restart-again.scn.in  a .spun that a restart started, by its mark on
#                              the screen, updates: it asks for a restart, so
#                              an update that does not take cannot loop
# Before the runs it adds the app rep001 to the e2e database (owner the e2e
# client, install_dir /apps/wifi/spun, the alias spun, which is the build's
# UPDATE_ID) and its zip to the e2e storage, and removes both after. The zip's
# spun.dot is dot/BUILD-test-s/spun, a working .spun with other bytes, or the
# file that SPUN_NEW names, such as a build of a later version. .spun reaches
# the server through gui-steps.py's proxy, whose log of commands must match.
# After each run it reads C:/dot/spun and /sys/spun.cat from the SD image with
# hdfmonkey.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
new=${SPUN_NEW:-$here/../dot/BUILD-test-s/spun}
map=$here/../dot/TMP-test/spun.map
need "$spun"
need "$new"
need "$map"
if cmp -s "$spun" "$new"; then echo "$spun and $new are the same" >&2; exit 1; fi

app=rep001
alias=spun
dir=/apps/wifi/spun
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Restart Test" $dir 9.9
apps alias $alias $app

mkdir -p "$(dirname "$zip")" "$work/zip"
cp "$new" "$work/zip/spun.dot"
(cd "$work/zip" && zip -X -q "$zip" spun.dot)
lines "$app 0000 0.1 C:$dir" > "$work/old.cat"
# The mark: the bytes of restart.asm's stub, as the numbers of a POKE
mark=$(python3 - "$map" "$spun" <<'END'
import re, sys
text = open(sys.argv[1]).read()
at, end = (int(re.search(rf"(?m)^{name}\s+= \$([0-9A-F]+)", text)[1], 16) for name in ("restart_asm_stub", "restart_asm_stub_end"))
print(",".join(map(str, open(sys.argv[2], "rb").read()[at - 0x2000:end - 0x2000])))
END
)

# start NAME: a run with its own proxy
start() {
    serve "$1" python3 "$here/gui-steps.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/$1.log"
    expand "$1" -e "s|@PORT@|$port|" -e "s|@CAT@|$work/old.cat|" -e "s|@FIND@|$SPUN_TEST_FIND|" -e "s|@MARK@|$mark|" -e "s|@README@|$here/../zip/README.txt|" > "$work/$1.scn"
    run_start "$1"
}
commands() { sed -En 's/^[0-9.]* (SP.*|GET .*)/\1/p' "$work/$1.log"; }
update=$(lines "SPINFO $alias 1" "GET $owner/$app-0001.zip")

start spun-restart
start spun-restart-gui
start spun-restart-again
runs_end

check "commands  find" "$(lines "$update" "SPINFO $alias 1" "SPFIND 1 $SPUN_TEST_FIND")" "$(commands spun-restart)"
check "commands  gui" "$(lines "$update" "SPINFO $alias 1")" "$(commands spun-restart-gui | head -3)"
check "commands  again" "$update" "$(commands spun-restart-again)"
for name in spun-restart spun-restart-gui spun-restart-again; do
    check "spun.cat  $name" "$app 0001 9.9 C:$dir" "$(on_card $name /sys/spun.cat)"
    card $name /dot/spun "$new"
done
suite_end
