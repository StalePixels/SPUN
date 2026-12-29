#include "hex.h"

static uint8_t nibble(char digit) {
    if(digit >= '0' && digit <= '9') return digit - '0';
    if(digit >= 'a' && digit <= 'f') return digit - 'a' + 10;
    return 0xFF;
}

bool hex_read(uint8_t *to, const char *from, uint8_t bytes) {
    uint8_t high, low;

    while(bytes--) {
        high = nibble(*from++);
        if(high == 0xFF) return false;
        low = nibble(*from++);
        if(low == 0xFF) return false;
        *to++ = (high << 4) | low;
    }
    return true;
}

static char digit(uint8_t value) {
    return value < 10 ? '0' + value : 'a' - 10 + value;
}

void hex_write(char *to, const uint8_t *from, uint8_t bytes) {
    while(bytes--) {
        *to++ = digit(*from >> 4);
        *to++ = digit(*from++ & 15);
    }
    *to = 0;
}
