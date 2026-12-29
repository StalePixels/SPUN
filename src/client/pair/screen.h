#ifndef SCREEN_H
#define SCREEN_H

#include <stdint.h>

#include "protocol.h"

#define SCREEN_COLUMNS 32

void screen_open(void);
void screen_close(void);
void screen_clear(void);
void text_centre(uint8_t row, const char *text);
void bar_open(const char *label);
void bar_set(uint16_t done, uint16_t total);
void qr_draw(const struct qr *qr);

#endif
