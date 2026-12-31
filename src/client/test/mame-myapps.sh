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
#   spun-queue-auto.scn.in     Auto in the queue, with an app that is up to date already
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
. "$(dirname "$0")/suite.sh"
need "$spun"
groups=" ${*:-get queue update gui saved} "
wanted() { [[ $groups == *" $1 "* ]]; }
cleanup() { data remove; }
server_up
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
    local name=$1 scn=$2 mode=$3 key=$4 cat=${5:-} extra=${6:-} put=
    : > "$work/$name.log"
    serve "$name" python3 "$here/myapps-test.py" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$mode" "$work/$name.log"
    [ -z "$key" ] || put="put $work/$key.key /sys/nbnid.key"
    expand "$scn" -e "s|@PORT@|$port|" -e "s|@KEY@|$put|" -e "s|@CAT@|$work/$cat.cat|" -e "s|@OLD@|$work/old|" \
        -e "s|@CHECK@|$extra|" -e "s|@LOG@|$work/$name.log|" -e "s|@STOPPED@|$work/$name.stopped|" -e "s|@SEEN@|$work/$name.seen|" > "$work/spun-myapps-$name.scn"
    run_start "spun-myapps-$name"
}
installed() {
    echo "$2 for mame-myapps.sh" > "$work/$2.txt"
    file "$1" "/apps/myapps/$2/$2.txt" "$work/$2.txt"
}
file() { card "spun-myapps-$1" "$2" "$3"; }
catalogue() { on_card "spun-myapps-$1" "$2" | sed '/^none$/d'; }
# The commands of the login and My Apps, the zips, and the errors, without the signatures
commands() { sed -En 's/^SPSIGN [0-9a-f]{64}$/SPSIGN/; /^(SP(AUTH|SIGN|HAVE|SYNC|ADD|STOP)|GET |< |dropped)/p' "$work/$1.log"; }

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
    runs_end
    check "nokey commands" "$(lines "$get_part" "$get_group")" "$(commands nokey)"
    check "old commands" "$(lines "$auth" "< BadCommand_ERROR" "$get_part" "$get_group")" "$(commands old)"
    check "unavailable commands" "$(lines "$auth" SPSIGN "< LoginUnavailable_ERROR" "$get_part" "$get_group")" "$(commands unavailable)"
    for name in nokey old unavailable; do got_get $name; done
    check "my apps after no login" "" "$(data show)"
fi

nbnid() { cd "$web" && exec node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$here/myapps.mjs" serve; }
serve nbnid nbnid
if wanted get; then
    start refused spun-myapps-get pass refused "" "check screen Session expired"
    start browser spun-myapps-refused pass refused installed
    start local spun-myapps-local pass "" installed
    start login spun-myapps-get pass good
    start drop spun-myapps-get drop good
    runs_end
    check "refused commands" "$(lines "$auth" SPSIGN "< LoginRefused_ERROR" "$get_part" "$get_group")" "$(commands refused)"
    check "browser commands" "$(lines "$auth" SPSIGN "< LoginRefused_ERROR" "$auth" SPSIGN "< LoginRefused_ERROR")" "$(commands browser)"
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
    lines "mym002 0001 1.0 C:/apps/elsewhere" > "$work/elsewhere.cat"
    start queue-auto spun-queue-auto pass "" elsewhere
    runs_end
    check "queue spun.cat" "$(lines "mym002 0001 1.0 C:/apps/myapps/mym002" "myo001 0001 1.0 C:/apps/myapps/myo001")" "$(catalogue queue /sys/spun.cat | sort)"
    for app in mym002 myo001; do installed queue $app; done
    check "queue-break spun.cat" "mym002 0001 1.0 C:/apps/myapps/mym002" "$(catalogue queue-break /sys/spun.cat)"
    installed queue-break mym002
    check "queue-auto spun.cat" "$(lines "mym002 0001 1.0 C:/apps/elsewhere" "myo001 0001 1.0 C:/apps/myapps/myo001")" "$(catalogue queue-auto /sys/spun.cat | sort)"
    installed queue-auto myo001
    check "queue-auto commands" "GET e2emyapps/myo001-0001.zip" "$(commands queue-auto)"
    file queue-auto /apps/elsewhere/mym002.txt none
    file queue-auto /apps/myapps/mym002/mym002.txt none
fi

if wanted update; then
    data state myr001 removed mym001 saved mys001 saved
    start update spun-myapps-update pass good update
    runs_end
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
    # My Apps between the stop and the undo: the scenario makes gui.stopped, and waits for gui.seen
    while [ ! -f "$work/gui.stopped" ] && kill -0 "${pids[0]}" 2>/dev/null; do sleep 0.1; done
    data show > "$work/stopped"
    echo seen > "$work/gui.seen"
    runs_end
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
    runs_end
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
    # BREAK goes down during the download of myg001, so it is the last one that goes in
    for name in saved-break saved-break-cli; do
        check "$name commands" "$(lines "$login" "GET e2emyapps/myz001-0001.zip" "GET e2emyapps/myc001-0001.zip" \
            "GET e2emyapps/myd001-0001.zip" "GET e2emyapps/myf001-0001.zip" "< NoFile_ERROR" "$get_part" "$get_group" "SPADD myg001")" "$(commands $name)"
        check "$name spun.cat" "$(lines "$(cat "$work/saved.cat")" "$got_group" | sort)" "$(catalogue $name /sys/spun.cat | sort)"
        installed $name myg001
        installed $name myp001
    done
    check "saved-yes-break commands" "$login" "$(commands saved-yes-break)"
    check "saved-yes-break spun.cat" "$(cat "$work/saved.cat")" "$(catalogue saved-yes-break /sys/spun.cat)"
    check "my apps after Auto" "$(printf '%s saved\n' "${apps[@]}" | sort)" "$(data show)"
fi

suite_end
