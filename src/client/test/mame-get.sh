#!/bin/bash
# Runs spun-get.scn.in in MAME through pinesy-harness, with the values in .env, twice, at the same time:
#   spun-get:   dot/BUILD-test/spun with no options (its default server)
#   spun-get-s: dot/BUILD-test-s/spun with -s and -p
# Exits with 1 if either run fails.
. "$(dirname "$0")/suite.sh"
server_up
# The app's title, which .spun prints before the unzip
title=$(python3 - "$here" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" "$SPUN_TEST_APP" <<'PY'
import importlib.util, sys
here, host, port, app = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
spec = importlib.util.spec_from_file_location('g', f'{here}/gui-test.py')
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
print(g.info(host, port, app)['title'])
PY
)

start() {
    spun=$here/../dot/$2/spun
    need "$spun"
    expand spun-get -e "s|@OPTS@|$3|" -e "s|@APP@|$SPUN_TEST_APP|g" -e "s|@FIND@|$SPUN_TEST_FIND|g" -e "s|@TITLE@|$title|g" > "$work/$1.scn"
    run_start "$1"
}
start spun-get BUILD-test ""
start spun-get-s BUILD-test-s "-s $SPUN_TEST_SERVER -p $SPUN_TEST_PORT "
runs_end
for name in spun-get spun-get-s; do on_card $name /sys/spun.cat; done
suite_end
