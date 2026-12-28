#ifndef KEYFILE_H
#define KEYFILE_H

#include <stdbool.h>
#include <stdint.h>

#define KEY_SIZE 16
#define KEYID_SIZE 8
#define KEYFILE_PATH "C:/sys/nbnid.key"
#define KEYFILE_MAX 255

struct keyfile {
    uint8_t id[KEYID_SIZE];
    uint8_t key[KEY_SIZE];
};

// text has room for KEYFILE_MAX bytes and a NUL, and is zeros after the call.
// False when there is no key file, or a damaged one
bool keyfile_read(struct keyfile *file, char *text);

#endif
