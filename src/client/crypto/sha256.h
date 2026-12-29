#ifndef SHA256_H
#define SHA256_H

#include <stdint.h>

#define SHA256_SIZE 32
#define SHA256_BLOCK 64

struct sha256 {
    uint32_t state[8];
    uint32_t bytes;
    uint8_t block[SHA256_BLOCK];
};

void sha256_init(struct sha256 *sha);
void sha256_update(struct sha256 *sha, const void *data, uint16_t length);
void sha256_final(struct sha256 *sha, uint8_t *digest);

#endif
