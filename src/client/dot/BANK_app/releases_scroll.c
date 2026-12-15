#include "../common/spun.h"
#include "../gui/gui.h"
#include "app.h"

// The selection stays on its release while that is in view, else moves to the nearest row in view, as relSel must be on screen
void releases_scroll(uint8_t row) __z88dk_fastcall {
    uint8_t last = releaseRows - REL_ROWS;
    uint8_t thumb = REL_ROW + 1 + releases_thumb();
    uint8_t top = relTop;

    if(row == REL_ROW) {
        if(top) top--;
    } else if(row == REL_ROW + REL_ROWS - 1) {
        if(top < last) top++;
    } else if(row < thumb) {
        top = top > REL_ROWS ? top - REL_ROWS : 0;
    } else if(row > thumb) {
        top = last - top > REL_ROWS ? top + REL_ROWS : last;
    }
    if(top == relTop) return;
    relTop = top;
    if(relSel < top) relSel = top;
    else if(relSel >= top + REL_ROWS) relSel = top + REL_ROWS - 1;
    releases_draw();
}
