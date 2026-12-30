#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

const unsigned char varsKey[] = "MOTD=";
uint8_t varsState;
uint16_t varsMotd;
static uint16_t value;

// The parser of SPVARS and of the .ini file, which has the same lines. After the last byte an LF ends a line that has none
void vars_start(void) {
    varsState = 0;
    varsMotd = 0;
}

void vars_byte(unsigned char chr) __z88dk_fastcall {
    if(chr == '\x0A') {
        if(varsState == VARS_VALUE) varsMotd = value;
        varsState = 0;
        return;
    }
    if(varsState < VARS_VALUE) {
        varsState = chr == varsKey[varsState] ? varsState + 1 : VARS_OTHER;
        value = 0;
    } else if(varsState == VARS_VALUE && chr != '\x0D') {
        chr -= '0';
        if(chr > 9 || value > 6553 || (value == 6553 && chr > 5)) varsState = VARS_BAD;
        else value = value * 10 + chr;
    }
}
