#!/bin/bash
# Runs spun-click.scn.in, the test of the GUI's clicks (the search field, the
# category picker and the buttons), in MAME through pinesy-harness, with
# dot/BUILD-test/spun from build.sh, against the test server in .env. Needs the
# e2e users, so run make e2e in src/web once after a reset. Before the run it adds
# the GUI test apps to the e2e database (src/web/e2e/gui-catalogue.mts) and
# removes them after it. The GUI reaches the server through gui-test.py's proxy,
# whose log of commands must match the scenario. Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { (cd "$web" && node e2e/gui-catalogue.mts remove) > /dev/null; }
server_up
(cd "$web" && node e2e/gui-catalogue.mts add)

serve proxy python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/commands.log"
app=$(gui_test appof "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "SPLIST 1" 12)
expand spun-click -e "s|@PORT@|$port|" -e "s|@APP12@|$app|" > "$work/spun-click.scn"
play spun-click

# The self-update's SPINFO comes first.
# A click in the search field with the pointer hidden, and the clicks that close
# the field, send no search. The app page asks for the app (SPINFO) and the list
# again after it, and each picker is one SPCATS. The click on Quit sends nothing.
want=$(printf '%s\n' "SPINFO spun 1" SPVARS "SPLIST 1" "SPINFO $app 1" "SPLIST 1" \
    "SPCATS 1" "SPCAT games 1" "SPCATS 1" "SPCAT games 1" "SPCATS 1" "SPLIST 1")
got=$(sed -n 's/^[0-9.]* \(SP.*\)/\1/p' "$work/commands.log")
check "commands" "$want" "$got"
suite_end
