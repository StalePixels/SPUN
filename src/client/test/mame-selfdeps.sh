#!/bin/bash
# Runs the tests of the dependencies of .spun itself, in MAME through
# pinesy-harness, with dot/BUILD-test/spun from build.sh as /dot/SPUN and an
# older serial of it in spun.cat, against the test server in .env. Every case is
# spun-selfdeps.scn.in: find with a quoted text, where the new release of .spun
# depends on one app:
#   new      the app is not installed: it goes in before .spun
#   have     it is installed already: no download of it
#   over     its file is on the card already: it is overwritten with no question
#   zipdir   its zip cannot be written on the card, so the download stops
#   nodir    its directory cannot be made: a file has the name of its parent
#   repair   .spun repairs itself (BUILD-test-repair), with the app installed:
#            one install of .spun, and no restart, as the version is the same
#   nozip    its zip is not on the server
#   core     it needs a newer core
#   gone     it is not on the server
#   badzip   its zip has a file name that NextZXOS cannot create
# In every case .spun itself is updated and the find runs.
# Before the runs it adds the app rep001, with the alias spun, and the apps
# dep001, dep002, dep003 and dep005 to the e2e database, all of the e2e client,
# and their zips to the e2e storage, and removes them after. rep001's spun.dot
# is dot/BUILD-test-s/spun, or the file that SPUN_NEW names, as in
# mame-restart.sh. .spun reaches the server through gui-steps.py's
# proxy, whose log of commands must match. After each run it reads the files and
# /sys/spun.cat from the SD image with hdfmonkey.
# Exits with 1 if a run or a check fails.
. "$(dirname "$0")/suite.sh"
new=${SPUN_NEW:-$here/../dot/BUILD-test-s/spun}
main=$spun
repair=$here/../dot/BUILD-test-repair/spun
need "$main"
need "$new"
need "$repair"
version=$(cat "$here/../VERSION")
readme=$here/../zip/README.txt

app=rep001
dir=/apps/wifi/spun
depdir=/apps/selfdeps/one
public=$storage/public/$owner
cleanup() {
    rm -f "$public"/{rep001,dep001,dep003,dep005}-0001.zip
    apps remove rep001 dep001 dep002 dep003 dep005
}
server_up
apps add $app "Restart Test" $dir "$version"
apps alias spun $app
apps add dep001 "Dependency One" $depdir 1.1
apps add dep002 "Dependency Two" $depdir 1.2
apps add dep003 "Dependency Three" $depdir 1.3
apps add dep005 "Dependency Five" $depdir 1.5
apps core dep003 16711680

mkdir -p "$public"
python3 - "$public" "$new" "$readme" <<'END'
import sys, zipfile
public, new, readme = sys.argv[1:]
def zipped(app, files):
    with zipfile.ZipFile(f'{public}/{app}-0001.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in files:
            z.writestr(name, data)
zipped('rep001', [('spun.dot', open(new, 'rb').read()), ('README.txt', open(readme, 'rb').read())])
zipped('dep001', [('DEP.TXT', 'dep001, for the self-update test of .spun\n')])
zipped('dep003', [('DEP.TXT', 'dep003, which needs a newer core\n')])
zipped('dep005', [('BAD*NAME.TXT', 'NextZXOS cannot create a file with this name\n')])
END

self="$app 0001 $version C:$dir"
dep="dep001 0001 1.1 C:$depdir"
lines "$app 0000 0.1 C:$dir" > "$work/old.cat"
lines "$app 0000 0.1 C:$dir" "$dep" > "$work/have.cat"
lines "$dep" > "$work/repair.cat"
echo 'old file, from before the run' > "$work/old"

# start CASE CAT PUT [CHECK...]: a run with its own proxy, the card's file PUT ("" for none) and the
# case's own steps, before the find is done
start() {
    local name=$1 cat=$2 put=$3
    shift 3
    [ -z "$put" ] || put="put $work/old $put"
    lines "$put" > "$work/$name.put"
    printf '%s\n' "$@" > "$work/$name.check"
    serve "$name" python3 "$here/gui-steps.py" proxy "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$work/$name.log"
    block PUT "$work/$name.put"
    blocks=("${block[@]}")
    block CHECK "$work/$name.check"
    expand spun-selfdeps "${blocks[@]}" "${block[@]}" -e "s|@PORT@|$port|" -e "s|@CAT@|$cat|" -e "s|@README@|$readme|" -e "s|@FIND@|$SPUN_TEST_FIND|" > "$work/$name.scn"
    run_start "$name"
}
commands() { sed -En 's/^[0-9.]* (SP.*|GET .*|LOG baddep.*)/\1/p' "$work/$1.log"; }

# result CASE CAT COMMANDS: what the update asked for between .spun's own SPINFO and its GET, the
# lines of spun.cat, and .spun's own file. The new .spun starts with its own SPINFO, but not in repair
result() {
    local want
    want=$(lines "$(info spun)" "SPDEPS $app 1" "$3" "$(get $app)")
    [ "$1" = repair ] || want=$(lines "$want" "$(info spun)")
    check "commands  $1" "$(lines "$want" "SPFIND 1 $SPUN_TEST_FIND")" "$(commands "$1")"
    check "spun.cat  $1" "$2" "$(on_card "$1" /sys/spun.cat)"
    card "$1" /dot/spun "$new"
}
info() { echo "SPINFO $1 1"; }
get() { echo "GET $owner/$1-0001.zip"; }

apps depends $app dep001
start new "$work/old.cat" "" "wait screen Dependency: Dependency One 1.1"
start have "$work/have.cat" ""
start over "$work/old.cat" $depdir/DEP.TXT
start zipdir "$work/old.cat" /tmp/dep001-0001.zip/X "wait screen $app Cannot create a file"
start nodir "$work/old.cat" /apps/selfdeps "wait screen $app Bad install directory"
spun=$repair
start repair "$work/repair.cat" "" "wait screen Repairing SPUN..."
spun=$main
runs_end

result new "$(lines "$self" "$dep")" "$(lines "$(info dep001)" "$(info dep001)" "$(get dep001)")"
card new $depdir/DEP.TXT "$public/dep001-0001.zip#DEP.TXT"
result have "$(lines "$self" "$dep")" "$(lines "$(info dep001)" "$(info dep001)")"
card have $depdir/DEP.TXT none
result over "$(lines "$self" "$dep")" "$(lines "$(info dep001)" "$(info dep001)" "$(get dep001)")"
card over $depdir/DEP.TXT "$public/dep001-0001.zip#DEP.TXT"
result zipdir "$self" "$(lines "$(info dep001)" "$(info dep001)" "$(get dep001)")"
card zipdir $depdir/DEP.TXT none
result nodir "$self" "$(lines "$(info dep001)" "$(info dep001)")"
result repair "$(lines "$dep" "$self")" "$(lines "$(info dep001)" "$(info dep001)")"

# one CASE DEPENDENCY COMMANDS TEXT: a case that needs its own release
one() {
    apps depends $app "$2"
    start "$1" "$work/old.cat" "" "wait screen $4"
    runs_end
    result "$1" "$self" "$3"
}
one nozip dep002 "$(lines "$(info dep002)" "$(info dep002)" "$(get dep002)")" "$app Release file not found"
one core dep003 "$(info dep003)" "$app Dependency dep003 needs c"
one gone dep004 "$(lines "$(info dep004)" "LOG baddep=dep004")" "Dependency dep004 is not on SPUN"
one badzip dep005 "$(lines "$(info dep005)" "$(info dep005)" "$(get dep005)")" "$app Cannot create a file"
suite_end
