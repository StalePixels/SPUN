#ifndef KEYFILE_H
#define KEYFILE_H

#include <stdbool.h>
#include <stdint.h>

#include "../crypto/derive.h"

#define KEYFILE_PATH "C:/sys/nbnid.key"
#define KEYFILE_MAX 255
#define DISPLAY_MAX 64
#define KEYFILE_TEXT 160

struct keyfile {
    uint8_t id[KEYID_SIZE];
    uint8_t key[KEY_SIZE];
    // Text for a person to read, cut to fit. It identifies nothing; id does
    char display[DISPLAY_MAX + 1];
};

enum { KEYFILE_OK, KEYFILE_NONE, KEYFILE_BAD };

// text has room for KEYFILE_MAX bytes and a NUL, and is zeros after the call
uint8_t keyfile_read(struct keyfile *file, char *text);

// 0, or the esxDOS error. On an error the file that was there before stays. text has room for
// KEYFILE_TEXT bytes, and is zeros after the call. NextZXOS reads it, so it is in main memory
int keyfile_write(const struct keyfile *file, char *text);

#endif
