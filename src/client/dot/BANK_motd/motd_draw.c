#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_app/app.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

// The scrollbar is in the half of the frame's cell that has no line, so the tilemap goes over the ULA there
void motd_draw(unsigned char *line, uint16_t top) {
    const unsigned char *end;
    uint16_t last = motdLines - MOTD_ROWS;
    uint8_t thumb = 0;
    uint8_t row = ULA_TILE_ROW + modal.top + 2;
    uint8_t index;
    unsigned char cell[2];

    if(motdLines > MOTD_ROWS) thumb = 1 + (top * (MOTD_ROWS - 3) + last / 2) / last;
    cell[1] = 0;
    for(index = 0; index != MOTD_ROWS; index++, row++) {
        end = tm_text(MOTD_TEXT_COL, row, line, ATTR_MODAL | ATTR_ULA_OVER);
        tm_blank(MOTD_TEXT_COL + (end - line), row, MODAL_TEXT + 1 - (end - line), ATTR_MODAL | ATTR_ULA_OVER);
        line = (unsigned char *)end;
        if(*line) line++;
        if(!thumb) continue;
        cell[0] = !index ? REL_SCROLL_UP : index == MOTD_ROWS - 1 ? REL_SCROLL_DOWN : index == thumb ? REL_SCROLL_THUMB : REL_SCROLL_TRACK;
        tm_text(MOTD_SCROLL_COL, row, cell, ATTR_MODAL);
    }
}
