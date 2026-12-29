#!/bin/bash
# Runs spun-many.scn.in in MAME through pinesy-harness, with dot/BUILD-test/spun
# from build.sh, against the test server in .env. many01's zip holds 30 files,
# more than the screen has rows, so the progress lines of the unzip scroll.
# After the run it reads every file from the SD image with hdfmonkey and
# compares it with the zip.
# Before the run it adds the app many01 to the e2e database (owner the e2e
# client, install_dir /apps/many) and its zip to the e2e storage, and removes
# both after. Exits with 1 if the run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
app=many01
dir=/apps/many
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Many Test" $dir 1.0

mkdir -p "$(dirname "$zip")" "$work/files"
python3 - "$zip" "$work/files" <<'PY'
import random, sys, zipfile
noise = random.Random(25)
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    for n in range(1, 31):
        data = bytes(noise.getrandbits(8) for _ in range(40960 if n % 5 == 0 else 2048))
        z.writestr(f'FILE{n:02}.BIN', data)
        open(f'{sys.argv[2]}/FILE{n:02}.BIN', 'wb').write(data)
PY

# The lines still on screen at the end: FILE11 to FILE30, each with its final count
for n in $(seq 11 30); do
    size=2K
    [ $((n % 5)) != 0 ] || size=40K
    echo "check screen FILE$n.BIN $size/$size"
done > "$work/screens"
block SCREENS "$work/screens"
expand spun-many -e "s|@HOST@|$SPUN_TEST_SERVER|" -e "s|@PORT@|$SPUN_TEST_PORT|" "${block[@]}" > "$work/spun-many.scn"
play spun-many
for file in "$work"/files/*; do card spun-many "$dir/$(basename "$file")" "$file"; done
suite_end
