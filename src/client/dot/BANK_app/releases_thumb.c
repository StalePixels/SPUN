#include "../common/spun.h"
#include "../gui/gui.h"
#include "app.h"

uint8_t releases_thumb(void) {
    uint16_t last = releaseRows - REL_ROWS;

    return ((uint16_t)relTop * (REL_ROWS - 3) + last / 2) / last;
}
