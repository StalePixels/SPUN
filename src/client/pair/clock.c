#include <arch/zxn.h>
#include <arch/zxn/sysvar.h>

#include "clock.h"

// The ROM's interrupt changes FRAMES at any moment, so a value counts once it reads the same twice
static uint32_t frames(void) {
    uint32_t now, again = 0xFFFFFFFF;

    do {
        now = again;
        again = ((uint32_t)SYSVAR_FRAMES[2] << 16) | ((uint16_t)SYSVAR_FRAMES[1] << 8) | SYSVAR_FRAMES[0];
    } while(now != again);
    return now;
}

uint32_t clock_after(uint16_t seconds) {
    return frames() + (uint32_t)seconds * (ZXN_READ_REG(REG_PERIPHERAL_1) & 4 ? 60 : 50);
}

// FRAMES has 24 bits
bool clock_past(uint32_t deadline) {
    uint32_t left = (deadline - frames()) & 0xFFFFFF;

    return !left || left > 0x7FFFFF;
}
