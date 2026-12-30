#!/bin/bash
# Runs the tests of Log In in the browser in MAME through pinesy-harness, with
# dot/BUILD-test/spun from build.sh, against the test server in .env. Each run
# has its own pairing server, nbnid/test/server.mjs with the key that build.sh
# made, on its own port: the port text in a copy of .spun is changed. The
# stand-in for NBN:ID is pair.mjs, which knows the keys those servers made.
#   approve        success, then logged in and My Apps synced in the same run,
#                  and the key file is the one .nbnid writes and reads
#                  (spun-pair.scn.in)
#   breakmake      BREAK while it makes the key (spun-pair-fail.scn.in, as all
#   breakconnect   ... while it connects         down to refused)
#   breakqr        ... at the QR code
#   deny, expire   the server's answer
#   drop           the server closes the connection
#   refused        no pairing server
#   old            the pairing succeeds, but SPUN's server is from before 1.0:
#                  "Not logged in" (spun-pair-fail.scn.in too)
#   lost           the link to SPUN does not open again (spun-pair-lost.scn.in)
#   none           a build with no pairing settings, dot/BUILD-test-repair/spun
#                  (spun-pair-none.scn.in)
# It uses the e2e data of mame-myapps.sh (myapps.mjs) and its proxy.
# usage: mame-pair.sh [RUN ...], all of them with no name.
# Needs nbnid/BUILD-test/nbnid, which nbnid/test/mame.mjs builds.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
plain=$here/../dot/BUILD-test-repair/spun
nbnid=$here/../nbnid/BUILD-test/nbnid
for file in "$spun" "$plain" "$here/pair.pem"; do need "$file"; done
need "$nbnid" "run nbnid/test/mame.mjs show first"

runs=" ${*:-approve breakmake breakconnect breakqr deny expire drop refused old lost none} "
cleanup() { data remove; }
server_up
version=$(cat "$here/../VERSION")
data add "$version"
data state myr001 removed mym001 saved

printf 'version=1\nid=0011223344556677\nkey=ffeeddccbbaa99887766554433221100\ndisplay=Fanny\n' > "$work/refused.key"
printf 'version=1\nid=0011223344556677\nkey=00112233445566778899aabbccddeeff\ndisplay=Fanny\n' > "$work/good.key"
printf 'myr001 0001 1.0 C:/apps/removed\nmyo001 0001 1.0 C:/apps/myapps/myo001\nmys001 0001 %s C:/apps/self\n' "$version" > "$work/pair.cat"
sed 's/^myo001 0001 1.0/myo001 0000 0.9/' "$work/pair.cat" > "$work/approve.cat"

serve nbnid node "$here/pair.mjs" serve "$work"

# start NAME SCENARIO PROXYMODE SERVERMODE DURING MESSAGE: one run in the background. SERVERMODE "" is no
# pairing server. DURING is the steps during the pairing: making, connecting and code wait for its three
# screens, then "break" holds BREAK until .spun waits for it to go up, and "answer" lets the server go on
start() {
    local name=$1 scn=$2 mode=$3 serves=$4 message=${6:-} pairport=1 dot=$work/$1.dot cat=pair word
    [[ $runs == *" $name "* ]] || return 0
    [ "$name" != approve ] || cat=approve
    for word in ${5:-}; do
        case $word in
            making) echo 'wait screen Making key' ;;
            connecting) lines 'wait screen Connecting' 'wait uart 192.0.2.1' ;;
            code) lines 'wait screen QR.XAL.IO/' 'wait screen BREAK Cancel' ;;
            break) lines 'press {BREAK}' 'wait port 0x00FE' 'release {BREAK}' ;;
            answer) echo "touch $work/$name.answer" ;;
        esac
    done > "$work/$name.during"
    block DURING "$work/$name.during"
    if [ -n "$serves" ]; then
        serve "$name-pairing" node "$here/../nbnid/test/server.mjs" --key "$here/pair.pem" --port 0 --mode "$serves" --release "$work/$name.answer"
        pairport=$port
    fi
    # Port 1 has no server
    if [ "$name" = none ]; then cp "$plain" "$dot"
    else
        # 192.0.2.1 is a documentation address: nothing answers, so the ESP keeps trying
        python3 - "$spun" "$dot" "$pairport" "$([ "$name" = breakconnect ] && echo 192.0.2.1 || echo 127.0.0.1)" <<'PY'
import sys
data = open(sys.argv[1], 'rb').read()
def put(old, new):
    global data
    at = data.index(old)
    data = data[:at] + new + data[at + len(new):]
assert data.count(b'48132\0') == 1
at = data.index(b'48132\0')
put(b'48132\0', sys.argv[3].encode().rjust(5, b'0'))
# The pairing's host is beside its port; the default server has the same text elsewhere
host = min((i for i in range(len(data)) if data.startswith(b'127.0.0.1\0', i)), key=lambda i: abs(i - at))
new = sys.argv[4].encode()
data = data[:host] + new + data[host + len(new):]
open(sys.argv[2], 'wb').write(data)
PY
    fi
    : > "$work/$name.log"
    serve "$name" python3 "$here/myapps-test.py" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$mode" "$work/$name.log"
    spun=$dot expand "$scn" -e "s|@NBNID@|$nbnid|" -e "s|@PORT@|$port|" -e "s|@CAT@|$work/$cat.cat|" -e "s|@GOOD@|$work/good.key|" \
        -e "s|@KEY@|put $work/refused.key /sys/nbnid.key|" "${block[@]}" -e "s|@MESSAGE@|$message|" \
        -e "s|@APPROVE@|$work/$name.answer|" > "$work/spun-pair-$name.scn"
    run_start "spun-pair-$name"
    ran="$ran $name"
}
ran=
on_card() { "$HDFMONKEY" get "$(run_dir "spun-pair-$1")/sd.img" "$2" "$work/got" > /dev/null 2>&1 && cat "$work/got" || echo none; rm -f "$work/got"; }
# The commands of the login and My Apps, the zips, the errors, and BLOCKSIZE, the first command of each connection with a reply
commands() { sed -En 's/^SPSIGN [0-9a-f]{64}$/SPSIGN/; s/^SPAUTH .*/SPAUTH/; /^(BLOCKSIZE|SP(AUTH|SIGN|HAVE|SYNC|ADD|STOP)|GET |< )/p' "$work/$1.log"; }
events() { grep -c "\"event\":\"$2\"" "$work/$1-pairing.served" || true; }

failed="spun-pair-fail pass"
start approve spun-pair pass approve
start breakmake $failed approve "making break" Cancelled
start breakconnect $failed "" "making connecting break" Cancelled
start breakqr $failed silent "making code break" Cancelled
start deny $failed deny "code answer" Denied
start expire $failed expire "code answer" Expired
runs_end
start drop $failed drop "code answer" "Connection lost"
start refused $failed "" making "Failed to connect"
start old spun-pair-fail old approve "code answer" "Not logged in"
start lost spun-pair-lost once approve
start none spun-pair-none pass ""
runs_end

opened="BLOCKSIZE 16384"
refused=$(lines SPAUTH SPSIGN "< LoginRefused_ERROR")
get_old="GET e2emyapps/myo001-0001.zip"
get_missing="GET e2emyapps/mym001-0001.zip"
self="mys001 0001 $version C:/apps/self"
for name in $ran; do
    case $name in
    approve)
        check "approve commands" "$(lines "$opened" "$refused" "$opened" SPAUTH SPSIGN "SPHAVE myr001 myo001" "SPSYNC 1" "$get_old" "$get_missing" "SPADD mym001" \
            "$opened" SPAUTH SPSIGN "SPHAVE myo001 mym001" "SPSYNC 1")" "$(commands approve)"
        check "approve key file" "$(node "$here/pair.mjs" key "$work/approve-pairing.served")" "$(on_card approve /sys/nbnid.key)"
        check "approve QR code" right "$(node "$here/pair.mjs" qr "$work/approve-pairing.served" "$(run_dir spun-pair-approve)/dump-qr.bin")"
        check "approve signature" 1 "$(grep -c '"right":true' "$work/approve-pairing.served" || true)"
        check "approve spun.cat" "$(lines "myo001 0001 1.0 C:/apps/myapps/myo001" "$self" "mym001 0001 1.0 C:/apps/myapps/mym001")" "$(on_card approve /sys/spun.cat)"
        check "approve my apps" "$(lines "mym001 saved" "myo001 saved" "myr001 removed")" "$(data show)"
        ;;
    old)
        # The second error of each connection is the answer to SPVARS
        check "old commands" "$(lines "$opened" SPAUTH "< BadCommand_ERROR" "< BadCommand_ERROR" "$opened" SPAUTH "< BadCommand_ERROR" "< BadCommand_ERROR" "$get_missing")" "$(commands old)"
        check "old key file" "$(node "$here/pair.mjs" key "$work/old-pairing.served")" "$(on_card old /sys/nbnid.key)"
        ;;
    lost)
        check "lost commands" "$(lines "$opened" "$refused")" "$(commands lost)"
        check "lost key file" "$(cat "$work/refused.key")" "$(on_card lost /sys/nbnid.key)"
        ;;
    none)
        check "none commands" "$(lines "$opened" "$opened" SPAUTH SPSIGN "SPHAVE myr001 myo001" "SPSYNC 1")" "$(commands none)"
        ;;
    *)
        check "$name commands" "$(lines "$opened" "$refused" "$opened" "$get_missing")" "$(commands "$name")"
        check "$name key file" "$(cat "$work/refused.key")" "$(on_card "$name" /sys/nbnid.key)"
        check "$name spun.cat" "$(cat "$work/pair.cat"; echo "mym001 0001 1.0 C:/apps/myapps/mym001")" "$(on_card "$name" /sys/spun.cat)"
        ;;
    esac
    case $name in
    breakmake) check "breakmake reached the server" 0 "$(events breakmake connect)" ;;
    breakqr | deny | expire | drop)
        check "$name reached the QR code" 1 "$(events "$name" pair)"
        check "$name closed the pairing link" 1 "$(events "$name" close)"
        ;;
    esac
done

suite_end
