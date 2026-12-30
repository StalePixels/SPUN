#!/bin/bash
# Runs the self-repair tests of .spun in MAME through pinesy-harness, with
# dot/BUILD-test-repair/spun from build.sh (SELF_REPAIR=1) as /dot/SPUN,
# against the test server in .env:
#   spun-repair.scn.in          a .spun copied into /dot by hand, with another
#                               app's line in spun.cat and none of its own:
#                               info repairs it first, then goes on
#   spun-repair-restart.scn.in  the same, with a release of another version:
#                               the repaired .spun starts again and goes on
#   spun-repair-get.scn.in      get spun with no spun.cat, the first install:
#                               no repair, a normal get
#   spun-repair-zip.scn.in      the zip's spun.bas, built here, with no
#                               spun.cat: it runs its spun.dot with get spun,
#                               straight to the server, then erases it
# Before the runs it adds the app rep001 to the e2e database (owner the e2e
# client, install_dir /apps/wifi/spun, the alias spun, which is the build's
# UPDATE_ID) and its zip to the e2e storage, and removes both after. The zip's
# spun.dot is dot/BUILD-test-s/spun, a working .spun with other bytes. .spun
# reaches the server through gui-steps.py's proxy, whose log of commands must
# match. After each run it reads C:/dot/spun, the app directory and
# /sys/spun.cat from the SD image with hdfmonkey.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
spun=$here/../dot/BUILD-test-repair/spun
bas=$here/../dot/BUILD-test-repair/spun.bas
new=$here/../dot/BUILD-test-s/spun
need "$spun"
need "$new"
if cmp -s "$spun" "$new"; then echo "$spun and $new are the same" >&2; exit 1; fi
version=$(cat "$here/../VERSION")

app=rep001
alias=spun
dir=/apps/wifi/spun
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Repair Test" $dir "$version"
apps alias $alias $app

mkdir -p "$(dirname "$zip")" "$work/zip"
cp "$new" "$work/zip/spun.dot"
cp "$here/../zip/README.txt" "$work/zip/README.txt"
(cd "$work/zip" && zip -X -q "$zip" spun.dot README.txt)
make -C "$here/../dot" SELF_REPAIR=1 BUILD_DIR=./BUILD-test-repair ./BUILD-test-repair/spun.bas
other="$SPUN_TEST_APP 0001 1.0 C:/apps/test"
lines "$other" > "$work/other.cat"

# start NAME: a run with its own proxy
start() {
    serve "$1" python3 "$here/gui-steps.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/$1.log"
    expand "$1" -e "s|@HOST@|127.0.0.1|" -e "s|@PORT@|$port|" -e "s|@CAT@|$work/other.cat|" -e "s|@BAS@|$bas|" -e "s|@APP@|$SPUN_TEST_APP|" > "$work/$1.scn"
    run_start "$1"
}
commands() { sed -En 's/^[0-9.]* (SP.*|GET .*)/\1/p' "$work/$1.log"; }
info_self="SPINFO $alias 1"
info_app="SPINFO $SPUN_TEST_APP 1"
get_self="GET $owner/$app-0001.zip"
readme=$here/../zip/README.txt

start spun-repair
start spun-repair-get
start spun-repair-zip
runs_end

check "commands  repair" "$(lines "$info_self" "$get_self" "$info_app")" "$(commands spun-repair)"
check "spun.cat  repair" "$(lines "$other" "$app 0001 $version C:$dir")" "$(on_card spun-repair /sys/spun.cat)"
check "commands  get" "$(lines "$info_self" "$info_self" "$get_self")" "$(commands spun-repair-get)"
check "spun.cat  get" "$app 0001 $version C:$dir" "$(on_card spun-repair-get /sys/spun.cat)"
for name in spun-repair spun-repair-get; do
    card $name /dot/spun "$new"
    card $name $dir/spun.dot none
    card $name $dir/README.txt "$readme"
done
check "spun.cat  zip" "$app 0001 $version C:$dir" "$(on_card spun-repair-zip /sys/spun.cat)"
card spun-repair-zip /apps/zip/spun.dot none
card spun-repair-zip /dot/spun "$new"
card spun-repair-zip $dir/README.txt "$readme"

apps version $app 0.0.1
start spun-repair-restart
runs_end
check "commands  restart" "$(lines "$info_self" "$get_self" "$info_self" "$info_app")" "$(commands spun-repair-restart)"
check "spun.cat  restart" "$(lines "$other" "$app 0001 0.0.1 C:$dir")" "$(on_card spun-repair-restart /sys/spun.cat)"
card spun-repair-restart /dot/spun "$new"
card spun-repair-restart $dir/README.txt "$readme"
suite_end
