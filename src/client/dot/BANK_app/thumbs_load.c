#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_net/reply.h"
#include "../BANK_screen/screen.h"
#include "app.h"
#include "cache.h"

// The cells over each picture are ATTR_BLACK, which is transparent in the tilemap, so Layer 2 shows through;
// they are drawn also when the pictures are already in Layer 2
unsigned char *thumbs_load(bool load) __z88dk_fastcall {
    struct l2_target rect;
    unsigned char *failed = NULL;
    unsigned char *error;
    uint8_t missing = 0;
    uint8_t slot;
    uint8_t row;

    for(slot = 1; slot <= SLOTS; slot++) {
        thumb_rect(slot, &rect);
        for(row = 0; row != rect.height / 8U; row++) tm_blank(rect.x / 4, rect.y / 8U + row, rect.width / 4U, ATTR_BLACK);
        if(!shotWidth[slot - 1]) missing |= 1 << slot;
    }
    if(!load) return NULL;

    intrinsic_di();
    pointer_hide();
    cache_load();
    for(slot = 1; slot <= SLOTS; slot++) {
        break_seen();
        if(missing & (1 << slot)) {
            cache_drop(slot);
            continue;
        }
        thumb_rect(slot, &rect);
        cache_open(slot - 1);
        error = _farWithPointer(BANK_NET, (far_ptr_fn_t)gui_get, &rect);
        cache_close(slot - 1, !error);
        if(!error) continue;
        failed = error;
        missing |= 1 << slot;
    }
    intrinsic_ei();

    for(slot = 1; slot <= SLOTS; slot++) {
        if(!(missing & (1 << slot))) continue;
        thumb_rect(slot, &rect);
        _farWithPointer(BANK_SCREEN, (far_ptr_fn_t)placeholder_draw, &rect);
    }
    return failed;
}
