#!/bin/bash
# Runs mame-app.sh (thumbnails and full screenshots) and mame-restart.sh (a zip) again, through a proxy that keeps
# .spun's BLOCKSIZE from the server. The server then sends 4K blocks while .spun has asked for 16K, as on a
# connection that the ESP opened again by itself after the server closed an idle one.
# Exits with 1 if either fails.
here=$(cd "$(dirname "$0")" && pwd)
export SPUN_TEST_SMALL_BLOCKS=1
status=0
"$here/mame-app.sh" || status=1
"$here/mame-restart.sh" || status=1
exit $status
