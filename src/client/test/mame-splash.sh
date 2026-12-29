#!/bin/bash
# Runs spun-splash.scn.in, the test of the GUI's splash, in MAME through
# pinesy-harness, with dot/BUILD-test/spun from build.sh, against the test server
# in .env (make e2e in src/web once after a reset). It checks the splash's last
# picture in Layer 2 (gui-test.py layer2), the hidden pointer during the splash
# (gui-test.py pointers) and the list after it. With
# SPUN_SNAPSHOTS=DIR it copies a snapshot of the splash to DIR as p79-splash.png,
# has MAME record the run, and makes DIR/p79-splash.mp4 from the recording, from
# just before the GUI opens until the list shows, at the 4:3 shape MAME shows
# (ffmpeg, or FFMPEG). The recording itself (about 750 MB) is deleted.
# Exits with 1 if the run fails.
. "$(dirname "$0")/suite.sh"
need "$spun"
server_up
expand spun-splash -e "s|@PORT@|$SPUN_TEST_PORT|" > "$work/spun-splash.scn"
[ -z "${SPUN_SNAPSHOTS:-}" ] || sed -i '' $'s/^steps$/mame -aviwrite splash.avi\\\nsteps/' "$work/spun-splash.scn"
play spun-splash
gui_test layer2 "$work/spun-splash.scn" "$run" "$SPUN_TEST_SERVER" "$SPUN_TEST_PORT" /nonexistent || status=1

if [ -n "${SPUN_SNAPSHOTS:-}" ]; then
    mkdir -p "$SPUN_SNAPSHOTS"
    cp "$run/snap/snap-splash.png" "$SPUN_SNAPSHOTS/p79-splash.png"
    # The time at which the splash was there, from the run's own log
    from=$(sed -n 's/^harness: step [0-9]* t=\([0-9]*\)\..* wait nextreg 0x69 .*/\1/p' "$run/mame.log" | head -1)
    "${FFMPEG:-ffmpeg}" -loglevel error -y -ss "$from" -t 3 -i "$run/snap/splash.avi" -an -c:v libx264 \
        -vf scale=640:480,setsar=1 -pix_fmt yuv420p -movflags +faststart "$SPUN_SNAPSHOTS/p79-splash.mp4"
    rm -f "$run/snap/splash.avi"
fi
suite_end
