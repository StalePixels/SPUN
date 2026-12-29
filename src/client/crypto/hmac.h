#ifndef HMAC_H
#define HMAC_H

#include <stdint.h>

void hmac_sha256(uint8_t *mac, const uint8_t *key, uint8_t key_length, const void *data, uint16_t length);

#endif
