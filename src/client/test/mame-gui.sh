#!/bin/bash
# Runs spun-gui.scn.in in MAME through pinesy-harness, with dot/BUILD-test/spun
# from build.sh, against the test server in .env. Needs the e2e users, so run
# make e2e in src/web once after a reset. Before the run it adds the GUI test
# apps to the e2e database (src/web/e2e/gui-catalogue.mts) and removes them
# after it. The GUI reaches the server through gui-test.py's proxy, whose log
# of commands must match the scenario. Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { (cd "$web" && node e2e/gui-catalogue.mts remove) > /dev/null; }
server_up
(cd "$web" && node e2e/gui-catalogue.mts add)

serve proxy python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/commands.log" "SPLIST 2" "$work/release"
expand spun-gui -e "s|@PORT@|$port|" -e "s|@LOG@|$work/commands.log|" -e "s|@RELEASE@|$work/release|" > "$work/spun-gui.scn"
play spun-gui

# The self-update's SPINFO comes first. Every page came from the server when it
# was shown, and the search with no text sent no SPFIND
want=$(printf '%s\n' "SPINFO spun 1" SPVARS "SPLIST 1" "SPLIST 2" "SPLIST 1" "SPFIND 1 zebra" "SPLIST 1" "SPLIST 1")
got=$(sed -n 's/^[0-9.]* \(SP.*\)/\1/p' "$work/commands.log")
check "commands" "$want" "$got"
suite_end
