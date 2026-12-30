#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_screen/screen.h"
#include "ui.h"

void modal_close(struct modal *modal) {
    uint8_t mmu2 = ZXN_READ_REG(REG_MMU0 + 2);
    uint8_t mmu3 = ZXN_READ_REG(REG_MMU0 + 3);

    ZXN_WRITE_MMU2(10);
    ZXN_WRITE_MMU3(11);
    box_erase(modal->top, modal->height + BOX_ROWS_MORE);
    _farWithPointer(BANK_SCREEN, (far_ptr_fn_t)cells_put, modal);
    ZXN_WRITE_MMU3(mmu3);
    ZXN_WRITE_MMU2(mmu2);
}
