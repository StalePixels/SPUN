#include "../common/spun.h"
#include "../gui/gui.h"
#include "ui.h"

// The ULA's part. The caller has page 10 at $4000
void modal_draw(struct modal *modal) {
    uint8_t rows = modal->height + BOX_ROWS_MORE;
    uint8_t x = BOX_LEFT + 1;
    uint8_t index;

    box_draw(modal->title, modal->top, rows);
    for(index = 0; index != modal->count; index++) {
        modal->left[index] = x;
        ula_button(x, modal->top + rows - 2, modal->labels[index], modal->shortcuts[index], modal->inks[index]);
        x += strlen(modal->labels[index]) + 3;
    }
}
