#include <string.h>

#include "hmac.h"
#include "sha256.h"

static struct sha256 sha;
static uint8_t pad[SHA256_BLOCK];

static void pad_start(uint8_t change) {
    uint8_t i;

    for(i = 0; i != SHA256_BLOCK; i++) pad[i] ^= change;
    sha256_init(&sha);
    sha256_update(&sha, pad, SHA256_BLOCK);
}

void hmac_sha256(uint8_t *mac, const uint8_t *key, uint8_t key_length, const void *data, uint16_t length) {
    memset(pad, 0, sizeof(pad));
    if(key_length > SHA256_BLOCK) {
        sha256_init(&sha);
        sha256_update(&sha, key, key_length);
        sha256_final(&sha, pad);
    } else memcpy(pad, key, key_length);

    pad_start(0x36);
    sha256_update(&sha, data, length);
    sha256_final(&sha, mac);

    pad_start(0x36 ^ 0x5c);
    sha256_update(&sha, mac, SHA256_SIZE);
    sha256_final(&sha, mac);
    memset(pad, 0, sizeof(pad));
}
