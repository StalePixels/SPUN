#!/bin/bash
# Runs the message of the day tests of the browser in MAME through pinesy-harness, with dot/BUILD-test/spun
# from build.sh, against the test server in .env:
#   spun-motd.scn.in        the latest message at the start and not at the second start, the MOTD button and
#                           key, Prev and Next over a message that is not public, and every way to close it.
#                           /sys/spun.ini has other lines, which stay
#   spun-motd-long.scn.in   a message longer than the window, to its last line, before the question about
#                           updates. No /sys/spun.ini
#   spun-motd-bad.scn.in    a /sys/spun.ini that cannot be read or written: the message at each start, and the
#                           browser goes on
#   spun-motd-none.scn.in   only a draft and a message that is not public: a dim button and no modal
# motd.mjs puts the messages in the e2e database, and takes them out after the runs.
# Needs the e2e users and the test app, so run make e2e in src/web once after a reset.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { motds clear; }
server_up

printf '; kept\r\n[browser]\r\n\r\nMOTDX=9\r\nMOTD=1\r\nCOLOUR=blue' > "$work/before.ini"
printf '; kept\r\n[browser]\r\n\r\nMOTDX=9\r\nMOTD=3\nCOLOUR=blue' > "$work/after.ini"
printf 'MOTD=3\n' > "$work/new.ini"
printf '%s 0000 0.9 C:/APPS/\n' "$SPUN_TEST_APP" > "$work/update.cat"

# start NAME: one run in the background, through its own proxy
start() {
    serve "$1" python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/$1.log"
    expand "$1" -e "s|@PORT@|$port|" -e "s|@INI@|$work/before.ini|" -e "s|@CAT@|$work/update.cat|" -e "s|@APP@|$SPUN_TEST_APP|" > "$work/$1.scn"
    run_start "$1"
}
commands() { sed -n 's/^[0-9.]* \(SP.*\)/\1/p' "$work/$1.log"; }

motds messages
start spun-motd
start spun-motd-long
start spun-motd-bad
runs_end
motds hidden
start spun-motd-none
runs_end

self="SPINFO spun 1"
# A closed message asks for no list, and ENTER still opens an app of the one there
check "motd commands" "$(lines "$self" SPVARS "SPMOTD 3" "SPLIST 1" SPMOTD "SPMOTD 1" "SPMOTD 3" SPMOTD "SPMOTD 1" "SPMOTD 3" SPMOTD \
    "$(commands spun-motd | grep '^SPINFO' | sed -n 2p)" "SPLIST 1" SPCATS\ 1 "SPLIST 1" "$self" SPVARS "SPLIST 1")" "$(commands spun-motd)"
card spun-motd /sys/spun.ini "$work/after.ini"
card spun-motd '/sys/spun.in$' none
check "long commands" "$(lines "$self" "SPINFO $SPUN_TEST_APP 1" SPVARS "SPMOTD 3" "SPLIST 1")" "$(commands spun-motd-long)"
card spun-motd-long /sys/spun.ini "$work/new.ini"
check "bad commands" "$(lines "$self" SPVARS "SPMOTD 3" "SPLIST 1" "$self" SPVARS "SPMOTD 3" "SPLIST 1")" "$(commands spun-motd-bad)"
check "none commands" "$(lines "$self" SPVARS "SPLIST 1")" "$(commands spun-motd-none)"
card spun-motd-none /sys/spun.ini none
suite_end
