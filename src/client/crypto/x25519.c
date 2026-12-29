#include <string.h>

#include "x25519.h"

typedef uint8_t fe[32];

const uint8_t x25519_base[X25519_SIZE] = { 9 };

static const fe a24 = { 0x41, 0xDB, 0x01 };

static uint8_t product[64];
static fe x1, x2, z2, x3, z3, a, aa, b, bb, e, da, cb;
static uint8_t clamped[32];

// (*into)[32] += (*from)[32] * by, and returns the carry byte
extern uint8_t fe_mul_byte(uint8_t *into, const uint8_t *from, uint8_t by);

// 2^256 is 38 mod p, so what overflows 256 bits comes back in times 38. After an overflow here the
// value is so small that the second time cannot go past the low two bytes
static void carry_in(uint8_t *out, uint8_t carry) {
    uint16_t sum = (uint16_t)carry * 38;
    uint8_t i;

    for(i = 0; i != 32; i++) {
        sum += out[i];
        out[i] = (uint8_t)sum;
        sum >>= 8;
    }
    sum = (uint8_t)-(uint8_t)sum & 38;
    sum += out[0];
    out[0] = (uint8_t)sum;
    out[1] += (uint8_t)(sum >> 8);
}

static void fe_mul(uint8_t *out, const uint8_t *left, const uint8_t *right) {
    uint8_t *at = product;
    uint8_t i;

    memset(product, 0, 32);
    for(i = 32; i; i--, at++) at[32] = fe_mul_byte(at, right, *left++);
    i = fe_mul_byte(product, product + 32, 38);
    carry_in(product, i);
    memcpy(out, product, 32);
}

static void fe_add(uint8_t *out, const uint8_t *left, const uint8_t *right) {
    uint16_t sum = 0;
    uint8_t *at = out;
    uint8_t i;

    for(i = 32; i; i--) {
        sum += *left++;
        sum += *right++;
        *at++ = (uint8_t)sum;
        sum >>= 8;
    }
    carry_in(out, (uint8_t)sum);
}

static uint8_t take(uint8_t *at, uint8_t amount) {
    int16_t left = -(int16_t)amount;
    uint8_t i;

    for(i = 32; i; i--) {
        left += *at;
        *at++ = (uint8_t)left;
        left >>= 8;
    }
    return (uint8_t)left & 38;
}

static void fe_sub(uint8_t *out, const uint8_t *left, const uint8_t *right) {
    int16_t sum = 0;
    uint8_t *at = out;
    uint8_t i;

    for(i = 32; i; i--) {
        sum += *left++;
        sum -= *right++;
        *at++ = (uint8_t)sum;
        sum >>= 8;
    }
    take(out, take(out, (uint8_t)sum & 38));
}

// No branch and no address depends on the bit
static void fe_swap(uint8_t *left, uint8_t *right, uint8_t bit) {
    uint8_t mask = (uint8_t)-bit;
    uint8_t change;
    uint8_t i;

    for(i = 32; i; i--) {
        change = (*left ^ *right) & mask;
        *left++ ^= change;
        *right++ ^= change;
    }
}

static uint8_t squares;
static x25519_progress tell;

static bool fe_square_times(uint8_t *at, uint8_t times) {
    while(times--) {
        fe_mul(at, at, at);
        if(++squares == 10) {
            squares = 0;
            if(!tell()) return false;
        }
    }
    return true;
}

// z^(p - 2), with the usual chain of 2^n - 1 powers
static bool fe_invert(uint8_t *z) {
    squares = 0;
    memcpy(a, z, 32);
    if(!fe_square_times(a, 1)) return false;
    memcpy(b, a, 32);
    if(!fe_square_times(b, 2)) return false;
    fe_mul(b, b, z);
    fe_mul(a, a, b);
    memcpy(e, a, 32);
    if(!fe_square_times(e, 1)) return false;
    fe_mul(b, b, e);

    memcpy(e, b, 32);
    if(!fe_square_times(e, 5)) return false;
    fe_mul(b, e, b);

    memcpy(e, b, 32);
    if(!fe_square_times(e, 10)) return false;
    fe_mul(aa, e, b);

    memcpy(e, aa, 32);
    if(!fe_square_times(e, 20)) return false;
    fe_mul(e, e, aa);
    if(!fe_square_times(e, 10)) return false;
    fe_mul(b, e, b);

    memcpy(e, b, 32);
    if(!fe_square_times(e, 50)) return false;
    fe_mul(aa, e, b);

    memcpy(e, aa, 32);
    if(!fe_square_times(e, 100)) return false;
    fe_mul(e, e, aa);
    if(!fe_square_times(e, 50)) return false;
    fe_mul(e, e, b);
    if(!fe_square_times(e, 5)) return false;
    fe_mul(z, e, a);
    return true;
}

// The one value below p. Adding 19 and dropping 2^255 takes p away; both passes always run
static void fe_freeze(uint8_t *at) {
    uint16_t sum;
    uint8_t mask;
    uint8_t pass, i;

    for(pass = 2; pass; pass--) {
        sum = 19;
        for(i = 0; i != 32; i++) {
            sum += at[i];
            product[i] = (uint8_t)sum;
            sum >>= 8;
        }
        mask = (uint8_t)-(uint8_t)((uint8_t)sum | (product[31] >> 7));
        product[31] = (product[31] & 0x7F) | ((uint8_t)sum << 7);
        for(i = 0; i != 32; i++) at[i] ^= (at[i] ^ product[i]) & mask;
    }
}

static bool ladder(void) {
    uint8_t swap = 0;
    uint8_t n = 255;
    uint8_t bit;

    while(n--) {
        bit = (clamped[n >> 3] >> (n & 7)) & 1;
        swap ^= bit;
        fe_swap(x2, x3, swap);
        fe_swap(z2, z3, swap);
        swap = bit;

        fe_add(a, x2, z2);
        fe_sub(b, x2, z2);
        fe_add(da, x3, z3);
        fe_sub(cb, x3, z3);
        fe_mul(da, da, b);
        fe_mul(cb, cb, a);
        fe_mul(aa, a, a);
        fe_mul(bb, b, b);

        fe_add(x3, cb, da);
        fe_mul(x3, x3, x3);
        fe_sub(z3, cb, da);
        fe_mul(z3, z3, z3);
        fe_mul(z3, z3, x1);

        fe_mul(x2, aa, bb);
        fe_sub(e, aa, bb);
        fe_mul(z2, e, a24);
        fe_add(z2, z2, aa);
        fe_mul(z2, z2, e);

        if(!tell()) return false;
    }
    fe_swap(x2, x3, swap);
    fe_swap(z2, z3, swap);
    return true;
}

static void forget(void) {
    memset(clamped, 0, 32);
    memset(product, 0, 64);
    memset(x2, 0, 32);
    memset(z2, 0, 32);
    memset(x3, 0, 32);
    memset(z3, 0, 32);
    memset(a, 0, 32);
    memset(aa, 0, 32);
    memset(b, 0, 32);
    memset(bb, 0, 32);
    memset(e, 0, 32);
    memset(da, 0, 32);
    memset(cb, 0, 32);
}

uint8_t x25519(uint8_t *result, const uint8_t *scalar, const uint8_t *point, x25519_progress progress) {
    uint8_t outcome = X25519_STOPPED;
    uint8_t any = 0;
    uint8_t i;

    tell = progress;
    memcpy(clamped, scalar, 32);
    clamped[0] &= 0xF8;
    clamped[31] = (clamped[31] & 0x7F) | 0x40;
    memcpy(x1, point, 32);
    x1[31] &= 0x7F;

    memset(x2, 0, 32);
    x2[0] = 1;
    memset(z2, 0, 32);
    memcpy(x3, x1, 32);
    memset(z3, 0, 32);
    z3[0] = 1;

    if(ladder() && fe_invert(z2)) {
        fe_mul(x2, x2, z2);
        fe_freeze(x2);
        memcpy(result, x2, 32);
        for(i = 0; i != 32; i++) any |= x2[i];
        outcome = any ? X25519_OK : X25519_ZERO;
    }
    forget();
    return outcome;
}
