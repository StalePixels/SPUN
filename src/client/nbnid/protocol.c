#include <string.h>

#include "../crypto/hex.h"
#include "../keyfile/keyfile.h"
#include "protocol.h"

// WORKAROUND(z88dk ldrr-warning): the plain form is strchr("0123456789ABCDEFGHJKMNPQRSTVWXYZ", digit),
// which prints warning 217 when a loop calls it
static bool crockford(char digit) {
    if(digit >= '0' && digit <= '9') return true;
    return digit >= 'A' && digit <= 'Z' && digit != 'I' && digit != 'L' && digit != 'O' && digit != 'U';
}

static bool slug_valid(const char *slug) {
    uint8_t length = 0;

    for(; *slug; slug++) {
        if(!crockford(*slug) || ++length > SLUG_MAX) return false;
    }
    return length != 0;
}

// 1 to 4 digits; 0 is no valid value for any field
static uint16_t number(const char *text) {
    uint16_t value = 0;
    uint8_t length = 0;

    for(; *text; text++) {
        if(*text < '0' || *text > '9' || ++length > 4) return 0;
        value = value * 10 + (*text - '0');
    }
    return value;
}

static char *field_end(char *field) {
    char *end = strchr(field, ' ');

    if(end) *end++ = 0;
    return end;
}

bool reply_qr(char *line, struct qr *qr) {
    char *seconds, *size, *rows;
    uint16_t value;
    uint8_t bytes;

    if(strncmp(line, "QR ", 3)) return false;
    line += 3;
    if(!(seconds = field_end(line)) || !(size = field_end(seconds)) || !(rows = field_end(size))) return false;

    if(!slug_valid(line)) return false;
    strcpy(qr->slug, line);

    qr->seconds = number(seconds);
    if(!qr->seconds || qr->seconds > SECONDS_MAX) return false;

    value = number(size);
    if(value < 21 || value > QR_SIZE_MAX || (value & 3) != 1) return false;
    qr->size = value;
    qr->stride = (qr->size + 7) >> 3;
    bytes = qr->size * qr->stride;
    return strlen(rows) == (uint16_t)bytes * 2 && hex_read(qr->rows, rows, bytes);
}

bool reply_nonce(const char *line, char *nonce) {
    uint8_t bytes[NONCE_HEX / 2];

    if(strncmp(line, "NONCE ", 6) || strlen(line) != 6 + NONCE_HEX || !hex_read(bytes, line + 6, NONCE_HEX / 2)) return false;
    strcpy(nonce, line + 6);
    return true;
}

bool reply_ok(const char *line, char *display) {
    if(strncmp(line, "OK", 2) || (line[2] && line[2] != ' ')) return false;
    memset(display, 0, DISPLAY_MAX + 1);
    if(line[2]) strncpy(display, line + 3, DISPLAY_MAX);
    return true;
}
