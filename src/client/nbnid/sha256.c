#include <string.h>

#include "sha256.h"

static const uint32_t K[64] = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
};

static const uint32_t start[8] = {
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
};

#define ROTR(x, n) (((x) >> (n)) | ((x) << (32 - (n))))

static uint32_t w[64];

// WORKAROUND(z88dk #3217): plain is K[i] and w[i], which warn. k is K and to is w
static void compress(struct sha256 *sha, const uint32_t *k, uint32_t *to) {
    uint32_t a, b, c, d, e, f, g, h, t1, t2;
    const uint8_t *in = sha->block;
    uint8_t i;

    for(i = 0; i != 16; i++, in += 4) {
        *to++ = ((uint32_t)in[0] << 24) | ((uint32_t)in[1] << 16) | ((uint32_t)in[2] << 8) | in[3];
    }
    for(; i != 64; i++, to++) {
        t1 = to[-2];
        t1 = ROTR(t1, 17) ^ ROTR(t1, 19) ^ (t1 >> 10);
        t2 = to[-15];
        t2 = ROTR(t2, 7) ^ ROTR(t2, 18) ^ (t2 >> 3);
        t1 += to[-7];
        t1 += t2;
        t1 += to[-16];
        *to = t1;
    }

    to -= 64;
    a = sha->state[0];
    b = sha->state[1];
    c = sha->state[2];
    d = sha->state[3];
    e = sha->state[4];
    f = sha->state[5];
    g = sha->state[6];
    h = sha->state[7];
    for(i = 0; i != 64; i++) {
        t1 = ROTR(e, 6) ^ ROTR(e, 11) ^ ROTR(e, 25);
        t1 += h;
        t1 += (e & f) ^ (~e & g);
        t1 += *k++;
        t1 += *to++;
        t2 = ROTR(a, 2) ^ ROTR(a, 13) ^ ROTR(a, 22);
        t2 += (a & b) ^ (a & c) ^ (b & c);
        h = g;
        g = f;
        f = e;
        e = d + t1;
        d = c;
        c = b;
        b = a;
        a = t1 + t2;
    }
    sha->state[0] += a;
    sha->state[1] += b;
    sha->state[2] += c;
    sha->state[3] += d;
    sha->state[4] += e;
    sha->state[5] += f;
    sha->state[6] += g;
    sha->state[7] += h;
}

void sha256_init(struct sha256 *sha) {
    memcpy(sha->state, start, sizeof(start));
    sha->bytes = 0;
}

void sha256_update(struct sha256 *sha, const void *data, uint16_t length) {
    const uint8_t *from = data;
    uint8_t used = (uint8_t)sha->bytes & (SHA256_BLOCK - 1);

    sha->bytes += length;
    while(length--) {
        sha->block[used++] = *from++;
        if(used == SHA256_BLOCK) {
            compress(sha, K, w);
            used = 0;
        }
    }
}

void sha256_final(struct sha256 *sha, uint8_t *digest) {
    uint32_t bits = sha->bytes << 3;
    uint32_t word;
    uint8_t used = (uint8_t)sha->bytes & (SHA256_BLOCK - 1);
    uint8_t i;

    sha->block[used++] = 0x80;
    if(used > SHA256_BLOCK - 8) {
        while(used != SHA256_BLOCK) sha->block[used++] = 0;
        compress(sha, K, w);
        used = 0;
    }
    while(used != SHA256_BLOCK - 4) sha->block[used++] = 0;
    for(i = SHA256_BLOCK; i != SHA256_BLOCK - 4; bits >>= 8) sha->block[--i] = (uint8_t)bits;
    compress(sha, K, w);

    for(i = 0; i != 8; i++) {
        word = sha->state[i];
        *digest++ = (uint8_t)(word >> 24);
        *digest++ = (uint8_t)(word >> 16);
        *digest++ = (uint8_t)(word >> 8);
        *digest++ = (uint8_t)word;
    }
    memset(sha, 0, sizeof(*sha));
    memset(w, 0, sizeof(w));
}
