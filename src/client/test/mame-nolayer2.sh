#!/bin/bash
# Runs spun-nolayer2.scn.in in MAME through pinesy-harness: the GUI of
# dot/BUILD-test/spun (from build.sh) must refuse to open when no 80K run of
# free pages is left for Layer 2, and leave nothing allocated. It builds the
# test tool fragment/fragment.c first. .spun connects to the test server in
# .env before it opens the GUI, so that server must run.
# Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
server_up

# z88dk runs in its Docker image, as for dot/Makefile, with both folders mounted at their own paths
fragment=$(cd "$here/fragment" && pwd -P)
build=$(cd "$work" && pwd -P)
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$fragment:$fragment" -v "$build:$build" -w "$build" z88dk/z88dk:latest \
    zcc +zxn -vn -startup=30 -clib=sdcc_iy -SO3 --opt-code-size "$fragment/fragment.c" -o fragment -subtype=dot -create-app

expand spun-nolayer2 -e "s|@FRAGMENT@|$work/fragment|" > "$work/spun-nolayer2.scn"
play spun-nolayer2
suite_end
