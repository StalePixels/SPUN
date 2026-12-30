#!/bin/bash
# Runs the install directory, overwrite and dot command tests of .spun in MAME
# through pinesy-harness, with dot/BUILD-test/spun from build.sh, against the
# test server in .env:
#   spun-dir-first.scn.in   get of an app with a suggested install directory:
#                           y takes it, .spun creates it and its parents
#   spun-dir-cancel.scn.in  get again over files that exist: Cancel at the first
#                           Overwrite question writes nothing
#   spun-dir-update.scn.in  update of dir001 and the test app: Cancel at
#                           dir001 stops the update, and both stay as they were
#   spun-dir-all.scn.in     the same: Once, then All, and no more questions
#   spun-dir-gui.scn.in     the GUI's dialogs for the same: the suggested
#                           directory, then Overwrite with Once and All
# Before the runs it adds the app dir001 to the e2e database (owner the e2e
# client, install_dir /apps/spundir/deep) and its zip to the e2e storage, and
# removes both after. The zip has two .dot files at its root, which must end
# in C:/dot without their extension and not in the app's directory, and one in
# a subdirectory, which stays. The runs go at the same time. After them it reads the files and
# /sys/spun.cat from the SD images with hdfmonkey, and checks the ULA during and
# after each GUI box (gui-steps.py ula).
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
app=dir001
dir=/apps/spundir/deep
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Dir Test" $dir 1.0

mkdir -p "$(dirname "$zip")"
python3 - "$zip" <<'PY'
import random, sys, zipfile
noise = random.Random(1)
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('DATA/ONE.BIN', bytes(noise.getrandbits(8) for _ in range(3000)))
    z.writestr('DATA/TWO.BIN', bytes(noise.getrandbits(8) for _ in range(3000)))
    z.writestr('DIRTEST.TXT', 'dir001, for the install directory test of .spun\n')
    z.writestr('SPUNDIR.DOT', 'not a real dot command, upper case extension\n')
    z.writestr('spuntiny.dot', 'not a real dot command, lower case extension\n')
    z.writestr('SUB/KEEP.DOT', 'not at the root, so it stays\n')
PY
printf 'old file, from before the run\n' > "$work/old"
printf '%s 0001 1.0 C:%s\n' "$app" "$dir" > "$work/old.cat"
printf '%s 0000 0.9 C:%s\n%s 0000 0.9 C:/APPS/\n' "$app" "$dir" "$SPUN_TEST_APP" > "$work/update.cat"


scenarios="first cancel update all gui"
for name in $scenarios; do
    expand spun-dir-$name -e "s|@CAT@|$work/old.cat|" -e "s|@OLD@|$work/old|g" -e "s|@UPDCAT@|$work/update.cat|" > "$work/spun-dir-$name.scn"
    run_start spun-dir-$name
done
runs_end

for name in spun-dir-first spun-dir-all spun-dir-gui; do
    check "$name spun.cat" "$app 0001 1.0 C:$dir" "$(on_card $name /sys/spun.cat)"
    for file in DATA/ONE.BIN DATA/TWO.BIN DIRTEST.TXT SUB/KEEP.DOT; do card $name $dir/$file "$zip#$file"; done
    card $name /dot/SPUNDIR "$zip#SPUNDIR.DOT"
    card $name /dot/spuntiny "$zip#spuntiny.dot"
    card $name $dir/SPUNDIR.DOT none
    card $name $dir/spuntiny.dot none
done

name=spun-dir-cancel
check "$name spun.cat" "$(cat "$work/old.cat")" "$(on_card $name /sys/spun.cat)"
card $name $dir/DIRTEST.TXT "$work/old"
card $name /dot/SPUNDIR "$work/old"
for file in $dir/DATA/ONE.BIN $dir/DATA/TWO.BIN $dir/SUB/KEEP.DOT /dot/spuntiny; do card $name $file none; done

name=spun-dir-update
check "$name spun.cat" "$(cat "$work/update.cat")" "$(on_card $name /sys/spun.cat)"
card $name $dir/DIRTEST.TXT "$work/old"
card $name $dir/DATA/ONE.BIN none
card $name /dot/SPUNDIR none
suite_end
