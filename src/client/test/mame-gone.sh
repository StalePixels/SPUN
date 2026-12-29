#!/bin/bash
# Runs the tests of an install directory that is not on the card any more in
# MAME through pinesy-harness, with dot/BUILD-test/spun from build.sh, against
# the test server in .env:
#   spun-gone-update.scn.in  update of an app, its dependency and the apps after
#                            them, also with a drive's root as the directory
#   spun-gone-get.scn.in     .spun's own update, then a get that installs again
#   spun-gone-gui.scn.in     an update and an install again in the browser
#   spun-gone-file.scn.in    a directory that cannot be made: still an error
# Before the runs it adds the user e2emyapps with its apps to the e2e database
# and storage (myapps.mjs), and removes them after. After each run it reads
# spun.cat and the files from the SD image with hdfmonkey. The runs go at the
# same time. SPUN_BIN=FILE runs another build of .spun instead.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
cleanup() { data remove; }
server_up
version=$(cat "$here/../VERSION")
data add "$version"

printf 'still here\n' > "$work/old"
cat > "$work/update.cat" <<'CAT'
myg001 0000 0.9 C:/apps/gone/group/deep
myp001 0000 0.9 C:/apps/gone/part
mym001 0000 0.9 C:/
mym002 0000 0.9 C:/apps/here/
myo001 0000 0.9 C:/apps/gone/slash/
CAT
printf 'mys001 0000 0.9 C:/apps/gone/self\nmym002 0001 1.0 C:/apps/gone/again\n' > "$work/get.cat"
printf 'myo001 0000 0.9 C:/apps/gone/old/deep\nmym002 0001 1.0 C:/apps/gone/again\n' > "$work/gui.cat"
printf 'myo001 0000 0.9 C:/apps/afile/deep\n' > "$work/file.cat"


# installed RUN ID DIR: the file of the app's zip is in DIR
installed() {
    echo "$2 for mame-myapps.sh" > "$work/$2.txt"
    card "spun-gone-$1" "$3/$2.txt" "$work/$2.txt"
}
after() { on_card "spun-gone-$1" /sys/spun.cat; }

for name in update get gui file; do
    expand spun-gone-$name -e "s|@PORT@|$SPUN_TEST_PORT|" -e "s|@CAT@|$work/$name.cat|" -e "s|@OLD@|$work/old|" > "$work/spun-gone-$name.scn"
    run_start spun-gone-$name
done
runs_end

check "update spun.cat" "$(sed 's/ 0000 0.9 / 0001 1.0 /' "$work/update.cat")" "$(after update)"
installed update myg001 /apps/gone/group/deep
installed update myp001 /apps/gone/part
installed update mym001 ""
installed update mym002 /apps/here
installed update myo001 /apps/gone/slash
card spun-gone-update /apps/here/KEEP.TXT "$work/old"
check "get spun.cat" "$(sed "s/ 0000 0.9 / 0001 $version /" "$work/get.cat")" "$(after get)"
installed get mys001 /apps/gone/self
installed get mym002 /apps/gone/again
check "gui spun.cat" "$(sed 's/ 0000 0.9 / 0001 1.0 /' "$work/gui.cat")" "$(after gui)"
installed gui myo001 /apps/gone/old/deep
installed gui mym002 /apps/gone/again
check "file spun.cat" "$(cat "$work/file.cat")" "$(after file)"

suite_end
