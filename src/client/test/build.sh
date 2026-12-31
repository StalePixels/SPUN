#!/bin/bash
# Builds the test binaries of .spun:
#   dot/BUILD-test/spun, dot/BUILD-test-posix/spun: SPUN_TEST_SERVER and SPUN_TEST_PORT
#     from .env are the default server, and SPUN_TEST_CLIENT_ID is the client id for the login.
#     BUILD-test pairs with nbnid/test/server.mjs on this machine: its key is made once, in pair.pem,
#     with the public half in pair.pub. mame-pair.sh changes the port in a copy of the build.
#   dot/BUILD-test-s/spun: the Makefile's default server, for the test of -s and -p. It has no "Log In".
#   dot/BUILD-test-repair/spun: as BUILD-test, with the self-repair, for mame-repair.sh.
#     The others have no self-repair, as a build of any NAME but spun.
# ZOPT is empty, for a faster build than the release's --max-allocs-per-node200000.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
set -a
. "$here/.env"
set +a

[ -f "$here/pair.pub" ] || node "$here/../nbnid/test/server.mjs" --make-key "$here/pair.pem" > "$here/pair.pub"
pair="NBNID_SERVER=127.0.0.1 NBNID_PORT=48132 NBNID_SERVER_KEY=$(cat "$here/pair.pub") NBNID_QR_HOST=QR.XAL.IO"

cd "$here/../dot"
# Empty, as .env.spun can have pairing settings
nopair="NBNID_SERVER="
test="SERVER=$SPUN_TEST_SERVER PORT=$SPUN_TEST_PORT NBNID_CLIENT_ID=$SPUN_TEST_CLIENT_ID"
make -j4 $test $pair SELF_REPAIR=0 ZOPT= BUILD_DIR=./BUILD-test binaries
rm -rf BUILD-test-posix
make $test $nopair SELF_REPAIR=0 POSIX_DIR=./BUILD-test-posix posix
make -j4 $nopair SELF_REPAIR=0 ZOPT= BUILD_DIR=./BUILD-test-s binaries
make -j4 $test $nopair SELF_REPAIR=1 ZOPT= BUILD_DIR=./BUILD-test-repair binaries
