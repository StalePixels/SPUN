#!/bin/bash
# Runs the self-replace test of .spun in MAME through pinesy-harness, with
# dot/BUILD-test/spun from build.sh as /dot/SPUN, against the test server in
# .env:
#   spun-self.scn.in  get of self01, whose zip has spun.dot at its root, so its
#                     target is C:/dot/spun, the .spun that is running. .spun
#                     replaces it and finishes; the new one then runs info
# Before the run it adds the app self01 to the e2e database (owner the e2e
# client, install_dir /apps/wifi/spun) and its zip to the e2e storage, and
# removes both after. The zip's spun.dot is dot/BUILD-test-s/spun, a working
# .spun with other bytes. After the run it reads C:/dot/spun, the app
# directory and /sys/spun.cat from the SD image with hdfmonkey.
# Exits with 1 if the run or a check fails.
. "$(dirname "$0")/suite.sh"
new=$here/../dot/BUILD-test-s/spun
need "$spun"
need "$new"
if cmp -s "$spun" "$new"; then echo "$spun and $new are the same" >&2; exit 1; fi

app=self01
dir=/apps/wifi/spun
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Self Test" $dir 1.0

mkdir -p "$(dirname "$zip")" "$work/zip"
cp "$new" "$work/zip/spun.dot"
cp "$here/../zip/README.txt" "$work/zip/README.txt"
(cd "$work/zip" && zip -X -q "$zip" spun.dot README.txt)

expand spun-self -e "s|@HOST@|$SPUN_TEST_SERVER|" -e "s|@PORT@|$SPUN_TEST_PORT|" -e "s|@OWNER@|$owner|" > "$work/spun-self.scn"
play spun-self
check "spun.cat  self" "$app 0001 1.0 C:$dir" "$(on_card spun-self /sys/spun.cat)"
card spun-self /dot/spun "$new"
card spun-self $dir/spun.dot none
card spun-self $dir/README.txt "$here/../zip/README.txt"
suite_end
