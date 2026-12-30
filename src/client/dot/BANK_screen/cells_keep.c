#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_ui/ui.h"
#include "screen.h"

static uint8_t kept[BOX_ROWS_MAX * BOX_COLUMNS * 2];

static void cells_move(struct modal *modal, bool restore) {
    uint8_t *cell = (uint8_t *)0x6C00 + ((ULA_TILE_ROW + modal->top) * GUI_COLUMNS + BOX_COL) * 2;
    uint8_t *at = kept;
    uint8_t rows = modal->height + BOX_ROWS_MORE;

    for(; rows; rows--) {
        if(restore) memcpy(cell, at, BOX_COLUMNS * 2);
        else memcpy(at, cell, BOX_COLUMNS * 2);
        cell += GUI_COLUMNS * 2;
        at += BOX_COLUMNS * 2;
    }
}

// The cells under a modal. The caller has page 11 at $6000
void cells_keep(struct modal *modal) {
    cells_move(modal, false);
}

void cells_put(struct modal *modal) {
    cells_move(modal, true);
}
