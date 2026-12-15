#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_net/reply.h"
#include "../BANK_screen/screen.h"
#include "app.h"

// From the SPINFO reply, which is still in the block, starting at relTop
void releases_draw(void) {
    uint8_t skip = relTop;
    uint8_t row = REL_ROW;
    uint8_t thumb;
    unsigned char cell[2];

    tm_text(REL_COL, REL_HEAD_ROW, (const unsigned char *)"Version", ATTR_KEY);
    tm_text(COL_REL_DATE, REL_HEAD_ROW, (const unsigned char *)"Date", ATTR_KEY);
    for(; row != REL_ROW + REL_ROWS; row++) tm_blank(REL_BAR_COL, row, REL_BAR_WIDTH, ATTR_TEXT);
    row = REL_ROW;

    _far(BANK_NET, (far_fn_t)reply_rewind);
    while(skip-- && _far(BANK_NET, (far_fn_t)gui_next_release));
    while(row != REL_ROW + REL_ROWS && _far(BANK_NET, (far_fn_t)gui_next_release)) {
        tm_text(REL_COL, row, version, ATTR_TEXT);
        tm_text(COL_REL_DATE, row, date, ATTR_TEXT);
        row++;
    }
    if(REL_SCROLLS) {
        thumb = REL_ROW + 1 + releases_thumb();
        cell[1] = 0;
        for(row = REL_ROW; row != REL_ROW + REL_ROWS; row++) {
            cell[0] = row == REL_ROW ? REL_SCROLL_UP : row == REL_ROW + REL_ROWS - 1 ? REL_SCROLL_DOWN : row == thumb ? REL_SCROLL_THUMB : REL_SCROLL_TRACK;
            tm_text(REL_SCROLL_COL, row, cell, ATTR_TEXT);
        }
    }
    if(releaseRows) tm_attr(REL_BAR_COL, REL_ROW + relSel - relTop, REL_SEL_WIDTH, ATTR_BAR);
}
