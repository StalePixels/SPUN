#!/bin/bash
# Runs spun-bomb.scn.in in MAME through pinesy-harness, with dot/BUILD-test/spun
# from build.sh, against the test server in .env. bomb01's zip holds
# BOMB.BIN, deflated, whose central directory says 100 bytes unpacked while
# the data inflates to 8 MB, then README.txt. The unzipper must stop with
# UNZIP_E_CHECK as soon as the output passes the stated size (unzip/inflate.asm,
# FinishBlock), so .spun ends soon after the unzip starts, leaves no BOMB.BIN,
# and writes no line to /sys/spun.cat. An unzipper that writes all 8 MB first
# is still writing at the limit of the scenario's last step.
# Before the run it adds the app bomb01 to the e2e database (owner the e2e
# client, install_dir /apps/bomb) and its zip to the e2e storage, and removes
# both after. Exits with 1 if the run or a check fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
app=bomb01
dir=/apps/bomb
zip=$storage/public/$owner/$app-0001.zip
cleanup() {
    rm -f "$zip"
    apps remove $app
}
server_up
apps add $app "Bomb Test" $dir 1.0

mkdir -p "$(dirname "$zip")"
python3 - "$zip" "$here/../zip/README.txt" <<'PY'
import struct, sys, zipfile
path, readme = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(path, 'w') as z:
    z.writestr(zipfile.ZipInfo('BOMB.BIN'), b'\0' * (8 << 20), compress_type=zipfile.ZIP_DEFLATED)
    z.write(readme, 'README.txt', compress_type=zipfile.ZIP_STORED)
data = bytearray(open(path, 'rb').read())
# The stated unpacked size of BOMB.BIN, in its local header and its central record
struct.pack_into('<I', data, 22, 100)
central = data.index(b'PK\x01\x02')
struct.pack_into('<I', data, central + 24, 100)
open(path, 'wb').write(data)
PY

expand spun-bomb -e "s|@HOST@|$SPUN_TEST_SERVER|" -e "s|@PORT@|$SPUN_TEST_PORT|" > "$work/spun-bomb.scn"
play spun-bomb
check "spun.cat  no $app" "" "$(on_card spun-bomb /sys/spun.cat | grep "^$app " || true)"
card spun-bomb $dir/BOMB.BIN none
card spun-bomb /tmp/$app-0001.zip none
suite_end
