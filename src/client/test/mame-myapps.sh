#!/bin/bash
# Runs the tests of the login and My Apps in MAME through pinesy-harness, with
# dot/BUILD-test/spun from build.sh, against the test server in .env, with the
# e2e suite's stand-in for NBN:ID (src/web/e2e/support/nbnid.ts):
#   spun-myapps-get.scn.in     get of an app with a dependency:
#     nokey        no key file, so no 1.0 command
#     old          a server from before 1.0: one SPAUTH, and no other 1.0 command
#     unavailable  the stand-in is not there: a get as with no key
#     refused      a key that NBN:ID does not know: the same, and "Session expired"
#     browser      the same key in the browser (spun-myapps-refused.scn.in): Stop updates changes nothing
#     local        Stop updates with no key file (spun-myapps-local.scn.in)
#     login        SPADD for the app, and not for its dependency
#     drop         the connection closes before SPADD: a new login, then SPADD again
#   spun-myapps-update.scn.in  the backfill, a removed app and a missing app
#   spun-myapps-gui.scn.in     the same in the browser, Stop, and its undo
#   spun-saved-update.scn.in, spun-saved-gui.scn.in
#                              the question for the saved apps, No and then Auto
#   spun-saved-break.scn.in, spun-saved-break-cli.scn.in
#                              BREAK during Auto, in the browser and in .spun update
#   spun-queue.scn.in          the install queue in the browser, with no key file
#   spun-queue-break.scn.in    Cancel and BREAK in the queue
#   spun-saved-yes-break.scn.in
#                              Yes to the question for the saved apps, then BREAK
# Before the runs it adds the user e2emyapps with its apps to the e2e database
# and storage (myapps.mjs), and removes them after. .spun reaches the server
# through the proxy of myapps-test.py, whose log of commands must match. After
# each run it reads spun.cat and the files from the SD image with hdfmonkey,
# and My Apps from the database. The runs of one group go at the same time.
# usage: mame-myapps.sh [get|queue|update|gui|saved ...], all of them with no name.
# SPUN_BIN=FILE runs another build of .spun instead.
# Exits with 1 if a run or a check fails.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
web=$(cd "$here/../../web" && pwd)
set -a
. "$here/.env"
set +a

spun=${SPUN_BIN:-$here/../dot/BUILD-test/spun}
[ -f "$spun" ] || { echo "No $spun: run build.sh first" >&2; exit 1; }
[ -n "${HDFMONKEY:-}" ] || { echo "HDFMONKEY is not set in .env" >&2; exit 1; }

groups=" ${*:-get queue update gui saved} "
wanted() { [[ $groups == *" $1 "* ]]; }
data() { (cd "$web" && node "$here/myapps.mjs" "$@"); }

work=$(mktemp -d)
started=()
finish() {
    for pid in "${started[@]}"; do kill "$pid" 2>/dev/null || true; done
    data remove || true
    [ -z "${SPUN_TEST_SERVER_DOWN:-}" ] || eval "$SPUN_TEST_SERVER_DOWN"
    rm -rf "$work"
}
trap finish EXIT
[ -z "${SPUN_TEST_SERVER_UP:-}" ] || eval "$SPUN_TEST_SERVER_UP"
version=$(cat "$here/../VERSION")
data add "$version"

# The stand-in's key, and one with the same id that it refuses
printf 'version=1\nid=0011223344556677\nkey=00112233445566778899aabbccddeeff\ndisplay=Fanny\n' > "$work/good.key"
printf 'version=1\nid=0011223344556677\nkey=ffeeddccbbaa99887766554433221100\ndisplay=Fanny\n' > "$work/refused.key"
printf 'still here\n' > "$work/old"
printf '# My list \r\nmyr001 0001 1.0 C:/apps/removed\nmys001 0001 %s C:/apps/self\r\n\n; end\t \r\nmyg001 0001 1.0 C:/apps/group\nmyp001 0001 1.0 C:/apps/part' "$version" > "$work/update.cat"
python3 - "$work/update.cat" "$work/dropped.cat" <<'PY'
import sys
text = open(sys.argv[1], 'rb').read()
open(sys.argv[2], 'wb').write(b''.join(line for line in text.splitlines(True) if not line.startswith(b'myr001 ')))
PY
printf 'myg001 0001 1.0 C:/apps/group\n' > "$work/installed.cat"
printf 'myr001 0001 1.0 C:/apps/removed\nmyo001 0000 0.9 C:/apps/myapps/myo001\nmys001 0001 %s C:/apps/self\n' "$version" > "$work/gui.cat"

# start NAME SCENARIO MODE KEY CAT CHECK: one run in the background, with its own proxy
start() {
    local name=$1 scn=$2 mode=$3 key=$4 cat=${5:-} extra=${6:-} port put=
    port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
    : > "$work/$name.log"
    python3 "$here/myapps-test.py" "$port" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$mode" "$work/$name.log" &
    started+=($!)
    disown $!
    [ -z "$key" ] || put="put $work/$key.key /sys/nbnid.key"
    sed -e "s|@SPUN@|$spun|" -e "s|@PORT@|$port|" -e "s|@KEY@|$put|" -e "s|@CAT@|$work/$cat.cat|" \
        -e "s|@OLD@|$work/old|" -e "s|@CHECK@|$extra|" "$here/$scn.scn.in" |
        python3 "$here/gui-test.py" rows "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" > "$work/spun-myapps-$name.scn"
    (cd "$PINESY_HARNESS" && ./run.py "$work/spun-myapps-$name.scn" --keep-image) > "$work/$name.out" 2>&1 &
    pids+=($!)
    names+=("$name")
}

# Waits for the runs of a group
finished() {
    local at
    for at in "${!pids[@]}"; do
        if wait "${pids[$at]}"; then echo "run       ${names[$at]} MATCH"
        else
            echo "run       ${names[$at]} DIFFERENT"
            cat "$work/${names[$at]}.out"
            status=1
        fi
        sed -n 's/^run dir *//p' "$work/${names[$at]}.out" | tee -a "$work/runs.list"
    done
    pids=()
    names=()
}

status=0
pids=()
names=()
check() {
    if [ "$2" = "$3" ]; then
        echo "$1 MATCH"
    else
        echo "$1 DIFFERENT"
        echo "  want: $(printf '%s' "$2" | tr '\n' ',')"
        echo "  got:  $(printf '%s' "$3" | tr '\n' ',')"
        status=1
    fi
}

run_dir() { sed -n 's/^run dir *//p' "$work/$1.out"; }

# file NAME REMOTE WANT: REMOTE has the bytes of the local file WANT, or with "none" is not there
file() {
    local got=none
    rm -f "$work/got"
    if "$HDFMONKEY" get "$(run_dir "$1")/sd.img" "$2" "$work/got" > /dev/null 2>&1; then
        got=other
        if cmp -s "$3" "$work/got"; then got=$3; fi
    fi
    check "$1 file $2" "$3" "$got"
}
installed() {
    printf '%s for mame-myapps.sh\n' "$2" > "$work/$2.txt"
    file "$1" "/apps/myapps/$2/$2.txt" "$work/$2.txt"
}
catalogue() {
    "$HDFMONKEY" get "$(run_dir "$1")/sd.img" "$2" "$work/spun.cat" > /dev/null 2>&1 || : > "$work/spun.cat"
    cat "$work/spun.cat"
}
# The commands of the login and My Apps, the zips, and the errors, without the signatures
commands() { sed -En 's/^SPSIGN [0-9a-f]{64}$/SPSIGN/; /^(SP(AUTH|SIGN|HAVE|SYNC|ADD|STOP)|GET |< |dropped)/p' "$work/$1.log"; }
said_run() { grep -c '^screen .*"Session expired.*MATCH' "$(run_dir "$1")/summary.txt" || true; }
lines() { printf '%s\n' "$@"; }

auth="SPAUTH 0011223344556677"
get_part="GET e2emyapps/myp001-0001.zip"
get_group="GET e2emyapps/myg001-0001.zip"
got_group=$(lines "myp001 0001 1.0 C:/apps/myapps/myp001" "myg001 0001 1.0 C:/apps/myapps/myg001")

got_get() {
    check "$1 spun.cat" "$got_group" "$(catalogue "$1" /sys/spun.cat)"
    installed "$1" myg001
    installed "$1" myp001
}

if wanted get; then
    # No stand-in: NBN:ID is down
    data state
    start nokey spun-myapps-get pass ""
    start old spun-myapps-get old good
    start unavailable spun-myapps-get pass good
    finished
    check "nokey commands" "$(lines "$get_part" "$get_group")" "$(commands nokey)"
    check "old commands" "$(lines "$auth" "< BadCommand_ERROR" "$get_part" "$get_group")" "$(commands old)"
    check "unavailable commands" "$(lines "$auth" SPSIGN "< LoginUnavailable_ERROR" "$get_part" "$get_group")" "$(commands unavailable)"
    for name in nokey old unavailable; do got_get $name; done
    check "my apps after no login" "" "$(data show)"
fi

(cd "$web" && exec node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$here/myapps.mjs" serve) &
started+=($!)
disown $!
sleep 2
if wanted get; then
    start refused spun-myapps-get pass refused "" "screen 19 Session expired"
    start browser spun-myapps-refused pass refused installed
    start local spun-myapps-local pass "" installed
    start login spun-myapps-get pass good
    start drop spun-myapps-get drop good
    finished
    check "refused commands" "$(lines "$auth" SPSIGN "< LoginRefused_ERROR" "$get_part" "$get_group")" "$(commands refused)"
    check "browser commands" "$(lines "$auth" SPSIGN "< LoginRefused_ERROR" "$auth" SPSIGN "< LoginRefused_ERROR")" "$(commands browser)"
    check "refused message" 1 "$(said_run refused)"
    check "browser spun.cat" "$(cat "$work/installed.cat")" "$(catalogue browser /sys/spun.cat)"
    check "local commands" "" "$(commands local)"
    check "local spun.cat" "" "$(catalogue local /sys/spun.cat)"
    check "login commands" "$(lines "$auth" SPSIGN "$get_part" "$get_group" "SPADD myg001")" "$(commands login)"
    check "drop commands" "$(lines "$auth" SPSIGN "$get_part" dropped "$get_group" "SPADD myg001" "< NotLoggedIn_ERROR" "$auth" SPSIGN "SPADD myg001")" "$(commands drop)"
    for name in refused login drop; do got_get $name; done
    check "my apps after get" "myg001 saved" "$(data show)"
fi

if wanted queue; then
    start queue spun-queue pass ""
    start queue-break spun-queue-break pass ""
    finished
    for name in queue queue-break; do
        python3 "$here/gui-test.py" ula "$work/spun-myapps-$name.scn" "$(run_dir $name)" || status=1
    done
    check "queue spun.cat" "$(lines "mym002 0001 1.0 C:/apps/myapps/mym002" "myo001 0001 1.0 C:/apps/myapps/myo001")" "$(catalogue queue /sys/spun.cat | sort)"
    for app in mym002 myo001; do installed queue $app; done
    check "queue-break spun.cat" "mym002 0001 1.0 C:/apps/myapps/mym002" "$(catalogue queue-break /sys/spun.cat)"
    installed queue-break mym002
fi

if wanted update; then
    data state myr001 removed mym001 saved mys001 saved
    start update spun-myapps-update pass good update
    finished
    check "update commands" "$(lines "$auth" SPSIGN "SPHAVE myr001 myg001 myp001" "SPSYNC 1" \
        "$auth" SPSIGN "SPHAVE myg001 myp001" "SPSYNC 1" "GET e2emyapps/mym001-0001.zip" "SPADD mym001")" "$(commands update)"
    file update /tmp/mid.cat "$work/dropped.cat"
    check "update spun.cat" "$(tr -d '\r' < "$work/dropped.cat"; echo; echo "mym001 0001 1.0 C:/apps/myapps/mym001")" "$(catalogue update /sys/spun.cat)"
    file update /apps/removed/KEEP.TXT "$work/old"
    installed update mym001
    check "update my apps" "$(lines "myg001 saved" "mym001 saved" "myr001 removed" "mys001 saved")" "$(data show)"
fi

if wanted gui; then
    data state myr001 removed mym001 saved mym002 saved
    start gui spun-myapps-gui pass good gui
    # My Apps between the stop and the undo
    for _ in $(seq 240); do
        if grep -q '^SPSTOP' "$work/gui.log"; then sleep 2; data show > "$work/stopped"; break; fi
        sleep 0.5
    done
    finished
    python3 "$here/gui-test.py" ula "$work/spun-myapps-gui.scn" "$(run_dir gui)" || status=1
    check "gui commands" "$(lines "$auth" SPSIGN "SPHAVE myr001 myo001" "SPSYNC 1" "GET e2emyapps/myo001-0001.zip" \
        "GET e2emyapps/mym001-0001.zip" "SPADD mym001" "SPSTOP myo001" \
        "$auth" SPSIGN "SPHAVE mym001" "SPSYNC 1" "GET e2emyapps/mym002-0001.zip" "SPADD mym002" \
        "GET e2emyapps/myo001-0001.zip" "SPADD myo001")" "$(commands gui)"
    self="mys001 0001 $version C:/apps/self"
    check "gui spun.cat after the stop" "$(lines "$self" "mym001 0001 1.0 C:/apps/myapps/mym001")" "$(catalogue gui /tmp/mid.cat)"
    check "gui my apps after the stop" "$(lines "mym001 saved" "mym002 saved" "myo001 removed" "myr001 removed")" "$(cat "$work/stopped" 2>/dev/null)"
    check "gui spun.cat" "$(lines "$self" "mym001 0001 1.0 C:/apps/myapps/mym001" "mym002 0001 1.0 C:/apps/myapps/mym002" \
        "myo001 0001 1.0 C:/apps/myapps/myo001")" "$(catalogue gui /sys/spun.cat)"
    for app in mym001 mym002 myo001; do installed gui $app; done
    check "gui my apps" "$(lines "mym001 saved" "mym002 saved" "myo001 saved" "myr001 removed")" "$(data show)"
fi

if wanted saved; then
    # The server gives them in the order of their titles: Broken, Card, Denied, Fails, Group, Missing, Nodir, Other
    apps=(myg001 mym001 mym002 myn001 myc001 myd001 myf001 myz001)
    want=$(lines "myg001 0001 1.0 C:/apps/myapps/myg001" "mym001 0001 1.0 C:/apps/myapps/mym001" "mym002 0001 1.0 C:/apps/myapps/mym002" \
        "myn001 0001 1.0 C:/" "myp001 0001 1.0 C:/apps/myapps/myp001")
    want=$(lines "$want" "mys001 0001 $version C:/apps/self")
    printf 'mys001 0001 %s C:/apps/self\n' "$version" > "$work/saved.cat"
    printf 'myn001 for mame-myapps.sh\n' > "$work/myn001.txt"
    login=$(lines "$auth" SPSIGN "SPSYNC 1")
    data state $(printf '%s saved ' "${apps[@]}")
    start saved-update spun-saved-update pass good saved
    start saved-gui spun-saved-gui pass good saved
    start saved-break spun-saved-break pass good saved
    start saved-break-cli spun-saved-break-cli pass good saved
    start saved-yes-break spun-saved-yes-break pass good saved
    finished
    python3 "$here/gui-test.py" ula "$work/spun-myapps-saved-gui.scn" "$(run_dir saved-gui)" || status=1
    for name in saved-update saved-gui; do
        check "$name commands" "$(lines "$login" "$login" "GET e2emyapps/myz001-0001.zip" "GET e2emyapps/myc001-0001.zip" \
            "GET e2emyapps/myd001-0001.zip" "GET e2emyapps/myf001-0001.zip" "< NoFile_ERROR" \
            "$get_part" "$get_group" "SPADD myg001" "GET e2emyapps/mym001-0001.zip" "SPADD mym001" "GET e2emyapps/myn001-0001.zip" "SPADD myn001" \
            "GET e2emyapps/mym002-0001.zip" "SPADD mym002")" "$(commands $name)"
        check "$name spun.cat after No" "$(cat "$work/saved.cat")" "$(catalogue $name /tmp/mid.cat)"
        check "$name spun.cat" "$want" "$(catalogue $name /sys/spun.cat | sort)"
        for app in myg001 myp001 mym001 mym002; do installed $name $app; done
        file $name /myn001.txt "$work/myn001.txt"
        for app in myc001 myd001 myf001 myz001; do file $name /tmp/$app-0001.zip none; done
        file $name /apps/myapps/myd001 "$work/old"
    done
    # Which app BREAK stops at depends on the speed of the run, but it is before the last two. Each app
    # that was asked for is complete: its line is there when it can be installed
    for name in saved-break saved-break-cli; do
        commands $name > "$work/break.log"
        check "$name stopped" "yes" "$(grep -q 'GET e2emyapps/my[a-z]001' "$work/break.log" && ! grep -Eq 'GET e2emyapps/(myn001|mym002)' "$work/break.log" && echo yes || echo no)"
        check "$name spun.cat" "$( (echo mys001; grep -Eo 'GET e2emyapps/(myp001|myg001|mym001)' "$work/break.log" | cut -d/ -f2) | sort)" \
            "$(catalogue $name /sys/spun.cat | cut -d' ' -f1 | sort)"
    done
    check "saved-yes-break commands" "$login" "$(commands saved-yes-break)"
    check "saved-yes-break spun.cat" "$(cat "$work/saved.cat")" "$(catalogue saved-yes-break /sys/spun.cat)"
    check "my apps after Auto" "$(printf '%s saved\n' "${apps[@]}" | sort)" "$(data show)"
fi

# The runs keep their images so that this script can read them; it deletes them when every check passed.
if [ "$status" -eq 0 ] && [ -f "$work/runs.list" ]; then
    while read -r r; do rm -f "$(readlink "$r/sd.img")" "$r/sd.img"; done < "$work/runs.list"
fi
exit $status
