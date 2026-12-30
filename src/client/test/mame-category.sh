#!/bin/bash
# Runs spun-category.scn.in, the test of the GUI's category filter, in MAME
# through pinesy-harness, with dot/BUILD-test/spun from build.sh, against the test server in .env. Needs the e2e users, so run
# make e2e in src/web once after a reset. Before the run it adds the GUI test
# apps to the e2e database (src/web/e2e/gui-catalogue.mts) and removes them
# after it. The GUI reaches the server through gui-test.py's proxy, whose log
# of commands must match the scenario. Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { (cd "$web" && node e2e/gui-catalogue.mts remove) > /dev/null; }
server_up
(cd "$web" && node e2e/gui-catalogue.mts add)

serve proxy python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/commands.log"
expand spun-category -e "s|@PORT@|$port|" > "$work/spun-category.scn"
play spun-category

# The self-update's SPINFO comes first.
# Leaving the picker with Edit, BREAK or Back (key C does nothing there) shows the catalogue again (SPLIST 1), and
# a cancelled search field sends nothing. The last SPLIST 1 is Help closing, which
# shows the page again
want=$(printf '%s\n' "SPINFO spun 1" SPVARS "SPLIST 1" "SPCATS 1" "SPLIST 1" "SPCATS 1" "SPLIST 1" "SPCATS 1" \
    "SPCAT games 1" "SPCAT games 1 zebra" "SPCATS 1" "SPFIND 1 zebra" "SPLIST 1" \
    "SPCATS 1" "SPLIST 1" "SPLIST 1")
got=$(sed -n 's/^[0-9.]* \(SP.*\)/\1/p' "$work/commands.log")
check "commands" "$want" "$got"
suite_end
