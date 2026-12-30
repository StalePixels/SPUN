#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_screen/screen.h"
#include "ui.h"

// Over the screen, in its middle, with height rows for text. The ULA draws the frame, the title bar and the buttons over
// cells with ATTR_ULA_OVER; the tilemap draws the text. Pages 10 and 11 are mapped at $4000 for both, as a block read may
// have left its buffer there
void modal_open(struct modal *modal) {
    uint8_t mmu2 = ZXN_READ_REG(REG_MMU0 + 2);
    uint8_t mmu3 = ZXN_READ_REG(REG_MMU0 + 3);
    uint8_t rows = modal->height + BOX_ROWS_MORE;
    uint8_t index;

    modal->top = (ULA_ROWS - rows) / 2;
    ZXN_WRITE_MMU2(10);
    ZXN_WRITE_MMU3(11);
    _farWithPointer(BANK_SCREEN, (far_ptr_fn_t)cells_keep, modal);
    for(index = 0; index != rows; index++) {
        tm_blank(BOX_COL, ULA_TILE_ROW + modal->top + index, BOX_COLUMNS, ATTR_MODAL | ATTR_ULA_OVER);
    }
    for(index = 0; index != modal->lineCount; index++) {
        tm_text(BOX_TEXT_COL, ULA_TILE_ROW + modal->top + 2 + index, modal->lines[index], ATTR_MODAL | ATTR_ULA_OVER);
    }
    modal_draw(modal);
    ZXN_WRITE_MMU3(mmu3);
    ZXN_WRITE_MMU2(mmu2);
}
