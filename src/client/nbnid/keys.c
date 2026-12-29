#include <stdint.h>
#include <z80.h>

#include "../../vendor/NBNtools/clients/common/util.h"
#include "keys.h"

bool key_down(void) {
    return (z80_inp(0x00FE) & 0x1F) != 0x1F;
}

bool break_down(void) {
    return !((z80_inp(0xFEFE) | z80_inp(0x7FFE)) & 1);
}

// Up for two looks in a row, so a bounce does not count
bool keys_settle(void) {
    bool go = true;
    uint8_t up = 0;

    while(up != 2) {
        if(break_down()) go = false;
        wait_frames(1);
        up = key_down() ? 0 : up + 1;
    }
    return go;
}

bool ask_yes(void) {
    keys_settle();
    for(;;) {
        if(break_down() || !(z80_inp(0x7FFE) & 8)) return false;
        if(!(z80_inp(0xDFFE) & 16)) return true;
    }
}
