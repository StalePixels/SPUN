#!/bin/bash
# Runs spun-drop.scn.in in MAME through pinesy-harness, with dot/BUILD-test/spun
# from build.sh, once for each stage at which gui-test.py's drop proxy closes
# the connection to the test server in .env:
#   connect   at once, before .spun has sent anything
#   request   on the first request, SPINFO, with no reply
#   midblock  in the middle of the first block of the zip
#   between   after the first block, when .spun asks for the next
# The runs go at the same time. At each stage .spun must end with an error (back
# in BASIC, not hung), and leave no zip in C:/tmp, no file in the install
# directory and no line in /sys/spun.cat.
# Before the runs it adds the app drop01 to the e2e database (owner the e2e
# client, install_dir /apps/drop) and its zip, 2 blocks of 16K and some bytes, to the
# e2e storage, and removes both after.
# SPUN_BIN=FILE runs another build of .spun instead, such as an older one.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
app=drop01
dir=/apps/drop
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Drop Test" $dir 1.0

mkdir -p "$(dirname "$zip")" "$work/zip"
cp "$here/../zip/README.txt" "$work/zip/README.txt"
head -c 40000 /dev/urandom > "$work/zip/DATA.BIN"
(cd "$work/zip" && zip -X -q -0 "$zip" README.txt DATA.BIN)


stages="connect request midblock between"
for stage in $stages; do
    serve $stage python3 "$here/gui-test.py" drop "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" $stage "$work/$stage.log"
    case $stage in
        midblock | between) lines 'wait screen Install to C:/apps/drop? (y/n)' 'type y' ;;
    esac > "$work/$stage.answer"
    block ANSWER "$work/$stage.answer"
    expand spun-drop -e "s|@HOST@|$SPUN_TEST_SERVER|" -e "s|@PORT@|$port|" "${block[@]}" > "$work/spun-drop-$stage.scn"
    run_start spun-drop-$stage
done
runs_end

for stage in $stages; do
    name=spun-drop-$stage
    echo "$stage proxy log:"; sed 's/^/  /' "$work/$stage.log"
    check "$stage dropped" "1" "$(grep -c "dropped $stage" "$work/$stage.log" || true)"
    card $name /tmp/$app-0001.zip none
    check "$stage spun.cat" "" "$(on_card $name /sys/spun.cat | grep "^$app " || true)"
    card $name $dir/DATA.BIN none
    card $name $dir/README.txt none
done
suite_end
