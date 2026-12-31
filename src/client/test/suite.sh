# Sourced by every mame-*.sh, before anything else: settings, the lock, the test server, the runs
# and the checks. A script sets cleanup() for what it adds to the e2e data, and ends with suite_end.
#
# The suites share one database, one storage directory and one SPUNServer, and the stand-in for
# NBN:ID has a fixed port, so one suite runs at a time: a second one waits here for the first.
set -euo pipefail

if [ -z "${SPUN_SUITE_LOCK:-}" ]; then
    exec python3 -c '
import fcntl, os, sys
lock = os.open("/tmp/spun-e2e-suite.lock", os.O_CREAT | os.O_RDWR, 0o666)
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    print("Another suite is running: waiting for it", file=sys.stderr, flush=True)
    fcntl.flock(lock, fcntl.LOCK_EX)
# The shell keeps the lock until it ends
os.set_inheritable(lock, True)
os.environ["SPUN_SUITE_LOCK"] = "1"
os.execv("/bin/bash", ["/bin/bash"] + sys.argv[1:])' "$0" "$@"
fi

here=$(cd "$(dirname "$0")" && pwd)
web=$(cd "$here/../../web" && pwd)
set -a
. "$here/.env"
set +a
[ -n "${HDFMONKEY:-}" ] || { echo "HDFMONKEY is not set in .env" >&2; exit 1; }
storage=$(sed -n 's/^E2E_STORAGE_DIR=//p' "$web/.env.e2e")
owner=$(sed -n 's/^E2E_CLIENT_USERNAME=//p' "$web/.env.e2e")

spun=${SPUN_BIN:-$here/../dot/BUILD-test/spun}
need() { [ -f "$1" ] || { echo "No $1: ${2:-run build.sh first}" >&2; exit 1; }; }

work=$(mktemp -d)
status=0
complete=
server=
started=()
names=()
pids=()
cleanup() { :; }
finish() {
    local pid
    for pid in "${started[@]:-}" "${pids[@]:-}"; do [ -z "$pid" ] || kill "$pid" 2>/dev/null || true; done
    cleanup || true
    [ -z "$server" ] || [ -z "${SPUN_TEST_SERVER_DOWN:-}" ] || eval "$SPUN_TEST_SERVER_DOWN" > "$work/down.log" 2>&1 || cat "$work/down.log"
    rm -rf "$work"
    # A script error before the end is a failure, also in a bash that gives the trap 0
    [ -n "$complete" ] || exit 1
}
trap finish EXIT

# Also takes out what a suite that was killed left in the e2e data
server_up() {
    server=up
    [ -z "${SPUN_TEST_SERVER_UP:-}" ] || eval "$SPUN_TEST_SERVER_UP" > "$work/up.log" 2>&1 || { cat "$work/up.log"; exit 1; }
    apps remove als001 als002 bomb01 dep001 dep002 dep003 dep005 dir001 drop01 many01 rep001 self01
    data remove
    motds clear
    (cd "$web" && node e2e/gui-catalogue.mts remove) > /dev/null
}
# The apps of apps.mjs, and mame-myapps.sh's of myapps.mjs, in the e2e database
apps() { (cd "$web" && node "$here/apps.mjs" "$@"); }
data() { (cd "$web" && node "$here/myapps.mjs" "$@"); }
# The messages of the day of motd.mjs. A public one opens over the screen of every browser
motds() { (cd "$web" && node "$here/motd.mjs" "$1"); }
gui_test() { python3 "$here/gui-test.py" "$@"; }

# serve NAME COMMAND...: a server in the background, that takes a free port itself and says
# "listening on 127.0.0.1:PORT" in $work/NAME.served, or the JSON event of nbnid/test/server.mjs.
# Sets port when it listens
serve() {
    local name=$1 pid n
    shift
    "$@" > "$work/$name.served" 2>&1 &
    pid=$!
    started+=("$pid")
    disown "$pid"
    for ((n = 0; n < 600; n++)); do
        port=$(sed -En 's/.*(listening on 127\.0\.0\.1:|"listening".*"port":)([0-9]+).*/\2/p' "$work/$name.served")
        [ -z "$port" ] || return 0
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.05
    done
    echo "$name does not listen:" >&2
    cat "$work/$name.served" >&2
    exit 1
}

# expand NAME [SED ARGUMENTS]: NAME.scn.in, with sed's changes and gui-test.py's @ lines, on stdout
expand() {
    local name=$1
    shift
    sed -e "s|@SPUN@|$spun|" "$@" "$here/$name.scn.in" | gui_test rows "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT"
}

# block KEY FILE: sed arguments, in the array block, that put the lines of FILE in the place of the line @KEY@
block() { block=(-e "/^@$1@\$/r $2" -e "/^@$1@\$/d"); }

# run_start NAME: $work/NAME.scn in the background. runs_end waits for all of them
run_start() {
    "$PINESY_HARNESS/run.py" "$work/$1.scn" --keep-image > "$work/$1.out" 2>&1 &
    pids+=("$!")
    names+=("$1")
}
run_dir() { sed -n 's/^run dir *//p' "$work/$1.out"; }
runs_end() {
    local at name result
    for at in "${!pids[@]}"; do
        name=${names[$at]}
        result=0
        wait "${pids[$at]}" || result=$?
        if [ "$result" = 0 ]; then echo "run       $name MATCH ($(sed -n 's/^steps *//p' "$work/$name.out"))"
        else
            echo "run       $name DIFFERENT"
            grep -v ' MATCH$' "$work/$name.out" || true
            status=1
        fi
        if [ -d "$(run_dir "$name")" ]; then run_dir "$name" >> "$work/runs.list"; fi
        gui_test after "$work/$name.scn" "$(run_dir "$name")" || status=1
    done
    pids=()
    names=()
}
# play NAME: one run, to its end. Sets run to its folder
play() {
    run_start "$1"
    runs_end
    run=$(run_dir "$1")
}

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
lines() { printf '%s\n' "$@"; }

# on_card RUN REMOTE: the text of REMOTE on the image of RUN, or none
on_card() {
    rm -f "$work/card"
    if "$HDFMONKEY" get "$(run_dir "$1")/sd.img" "$2" "$work/card" > /dev/null 2>&1; then cat "$work/card"; else echo none; fi
}
# card RUN REMOTE WANT: REMOTE has the bytes of the local file WANT, or of the entry ENTRY of a zip
# with "ZIP#ENTRY", or with "none" is not there
card() {
    local got=none
    rm -f "$work/card" "$work/want"
    if "$HDFMONKEY" get "$(run_dir "$1")/sd.img" "$2" "$work/card" > /dev/null 2>&1; then
        got=other
        case $3 in
            none) ;;
            *'#'*) python3 -c 'import sys, zipfile; open(sys.argv[3], "wb").write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))' "${3%%#*}" "${3#*#}" "$work/want" ;;
            *) cp "$3" "$work/want" ;;
        esac
        if [ -f "$work/want" ] && cmp -s "$work/want" "$work/card"; then got=$3; fi
    fi
    check "$1 file $2" "$3" "$got"
}

# The runs keep their images so that the script can read them. They go when every check passed
suite_end() {
    local r
    if [ "$status" -eq 0 ] && [ -f "$work/runs.list" ]; then
        while read -r r; do rm -f "$(readlink "$r/sd.img")" "$r/sd.img"; done < "$work/runs.list"
    fi
    complete=yes
    exit "$status"
}
