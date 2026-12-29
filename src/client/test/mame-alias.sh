#!/bin/bash
# Runs the alias tests of .spun get in MAME through pinesy-harness, with
# dot/BUILD-test/spun from build.sh, against the test server in .env:
#   spun-alias.scn.in        get by the alias spunalias installs als001 under
#                            its real id; a second get by the alias finds it
#                            installed
#   spun-alias-moved.scn.in  with spunalias moved to als002 in the database,
#                            get by the alias installs als002; get of an
#                            unknown alias, through gui-test.py's proxy, gets
#                            NoApp_ERROR and ends .spun with an error
# Before the runs it adds als001 and als002 (owner the e2e client, each with a
# suggested install directory, so no browser opens) and the alias to the e2e
# database, and their zips to the e2e storage, and removes them after. After
# each run it reads /sys/spun.cat and the installed files from the SD image
# with hdfmonkey.
# The scenario checks that the error is the one of the get of the unknown alias.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
alias=spunalias

cleanup() {
    rm -f "$storage/public/$owner/als001-0001.zip" "$storage/public/$owner/als002-0001.zip"
    apps remove als001 als002
}
server_up
apps add als001 "Alias Test A" /apps/alsa 1.0
apps add als002 "Alias Test B" /apps/alsb 1.0
apps alias $alias als001

mkdir -p "$storage/public/$owner"
for id in als001 als002; do
    python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1], "w").writestr(sys.argv[2].upper() + ".TXT", sys.argv[2] + ", for the alias test of .spun\n")' \
        "$storage/public/$owner/$id-0001.zip" "$id"
    echo "$id, for the alias test of .spun" > "$work/$id.txt"
done
printf 'als001 0001 1.0 C:/apps/alsa\n' > "$work/als001.cat"

serve proxy python3 "$here/gui-test.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/commands.log"
scenario() { expand "$1" -e "s|@CAT@|$work/als001.cat|" -e "s|@ALIAS@|$alias|g" -e "s|@PORT@|$port|" > "$work/$1.scn"; play "$1"; }

scenario spun-alias
check "spun.cat  alias" "als001 0001 1.0 C:/apps/alsa" "$(on_card spun-alias /sys/spun.cat)"
card spun-alias /apps/alsa/ALS001.TXT "$work/als001.txt"

apps alias $alias als002
scenario spun-alias-moved
check "spun.cat  moved" "$(lines "als001 0001 1.0 C:/apps/alsa" "als002 0001 1.0 C:/apps/alsb")" "$(on_card spun-alias-moved /sys/spun.cat)"
card spun-alias-moved /apps/alsb/ALS002.TXT "$work/als002.txt"
# Every start of .spun first asks for its own latest release (self_update); that request and its reply are left out
check "server    unknown alias" "$(lines "SPINFO nosuchalias 1" "< NoApp_ERROR")" "$(sed -En 's/^([0-9.]* )?(SP.*|GET .*|< .*)/\2/p' "$work/commands.log" | awk '/^SPINFO spun 1$/ { skip = 1; next } skip && /^< / { skip = 0; next } { skip = 0; print }')"
suite_end
