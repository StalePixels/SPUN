#ifndef DERIVE_H
#define DERIVE_H

#include <stdint.h>

#define KEY_SIZE 16
#define KEYID_SIZE 8
// XXX-XXX and its NUL
#define CHECK_TEXT 8

struct pairing {
    uint8_t key[KEY_SIZE];
    uint8_t id[KEYID_SIZE];
    char check[CHECK_TEXT];
};

void derive(struct pairing *pairing, const uint8_t *shared, const uint8_t *next_public, const uint8_t *server_public);

#endif
