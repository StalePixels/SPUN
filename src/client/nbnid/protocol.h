#ifndef PROTOCOL_H
#define PROTOCOL_H

#include <stdbool.h>
#include <stdint.h>

#define SLUG_MAX 4
#define SECONDS_MAX 3600
// A version 4 QR code. "QR ", the slug, the seconds, the size and its rows in hex fit in REPLY_MAX
#define QR_SIZE_MAX 33
#define QR_ROWS_MAX (QR_SIZE_MAX * 5)
#define REPLY_MAX 384
#define NONCE_HEX 32

struct qr {
    char slug[SLUG_MAX + 1];
    uint16_t seconds;
    uint8_t size;
    uint8_t stride;
    uint8_t rows[QR_ROWS_MAX];
};

// Each takes a whole line, without its LF. False: the line is not valid
bool reply_qr(char *line, struct qr *qr);
bool reply_nonce(const char *line, char *nonce);
bool reply_ok(const char *line, char *display);

#endif
