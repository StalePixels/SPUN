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
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
web=$(cd "$here/../../web" && pwd)
set -a
. "$here/.env"
set +a

spun=${SPUN_BIN:-$here/../dot/BUILD-test/spun}
[ -f "$spun" ] || { echo "No $spun: run build.sh first" >&2; exit 1; }
[ -n "${HDFMONKEY:-}" ] || { echo "HDFMONKEY is not set in .env" >&2; exit 1; }

data() { (cd "$web" && node "$here/myapps.mjs" "$@"); }

work=$(mktemp -d)
finish() {
    data remove || true
    [ -z "${SPUN_TEST_SERVER_DOWN:-}" ] || eval "$SPUN_TEST_SERVER_DOWN"
    rm -rf "$work"
}
trap finish EXIT
[ -z "${SPUN_TEST_SERVER_UP:-}" ] || eval "$SPUN_TEST_SERVER_UP"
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

status=0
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
# installed RUN ID DIR: the file of the app's zip is in DIR
installed() {
    "$HDFMONKEY" get "$work/$1.img" "$3/$2.txt" "$work/got" > /dev/null 2>&1 || : > "$work/got"
    check "$1 file $3/$2.txt" "$2 for mame-myapps.sh" "$(cat "$work/got")"
}

pids=()
for name in update get gui file; do
    sed -e "s|@SPUN@|$spun|" -e "s|@PORT@|$SPUN_TEST_PORT|" -e "s|@CAT@|$work/$name.cat|" -e "s|@OLD@|$work/old|" \
        "$here/spun-gone-$name.scn.in" |
        python3 "$here/gui-test.py" rows "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" > "$work/spun-gone-$name.scn"
    (cd "$PINESY_HARNESS" && ./run.py "$work/spun-gone-$name.scn" --keep-image) > "$work/$name.out" 2>&1 &
    pids+=($!)
done
for name in update get gui file; do
    ended=0
    wait "${pids[0]}" || ended=$?
    pids=("${pids[@]:1}")
    [ "$ended" -eq 0 ] || cat "$work/$name.out"
    check "$name run" 0 "$ended"
    run=$(sed -n 's/^run dir *//p' "$work/$name.out")
    echo "$run" | tee -a "$work/runs.list"
    ln -s "$run/sd.img" "$work/$name.img"
    # ON ERROR fetches $0000 once, so noreset cannot be used; a crash resets the machine
    check "$name machine reset after boot" "" "$(grep -E '^harness: reset t=([89]|[1-9][0-9])\.[0-9]* machine reset' "$run/mame.log" || true)"
    "$HDFMONKEY" get "$run/sd.img" /sys/spun.cat "$work/$name.after" > /dev/null 2>&1 || : > "$work/$name.after"
done

check "update spun.cat" "$(sed 's/ 0000 0.9 / 0001 1.0 /' "$work/update.cat")" "$(cat "$work/update.after")"
installed update myg001 /apps/gone/group/deep
installed update myp001 /apps/gone/part
installed update mym001 ""
installed update mym002 /apps/here
installed update myo001 /apps/gone/slash
"$HDFMONKEY" get "$work/update.img" /apps/here/KEEP.TXT "$work/got" > /dev/null 2>&1 || : > "$work/got"
check "update file /apps/here/KEEP.TXT" "still here" "$(cat "$work/got")"
check "get spun.cat" "$(sed "s/ 0000 0.9 / 0001 $version /" "$work/get.cat")" "$(cat "$work/get.after")"
installed get mys001 /apps/gone/self
installed get mym002 /apps/gone/again
check "gui spun.cat" "$(sed 's/ 0000 0.9 / 0001 1.0 /' "$work/gui.cat")" "$(cat "$work/gui.after")"
installed gui myo001 /apps/gone/old/deep
installed gui mym002 /apps/gone/again
check "file spun.cat" "$(cat "$work/file.cat")" "$(cat "$work/file.after")"

# The runs keep their images so that this script can read them; it deletes them when every check passed.
if [ "$status" -eq 0 ]; then
    while read -r r; do rm -f "$(readlink "$r/sd.img")" "$r/sd.img"; done < "$work/runs.list"
fi
exit $status
