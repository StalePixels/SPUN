#ifndef X25519_H
#define X25519_H

#include <stdbool.h>
#include <stdint.h>

#define X25519_SIZE 32

// Calls to the progress function in one x25519(): one a bit of the scalar, then the inversion
#define X25519_STEPS 280

typedef bool (*x25519_progress)(void);

enum { X25519_OK, X25519_STOPPED, X25519_ZERO };

extern const uint8_t x25519_base[X25519_SIZE];

// Stops when progress returns false. X25519_ZERO: the result is all zero, so point is not a safe public key
uint8_t x25519(uint8_t *result, const uint8_t *scalar, const uint8_t *point, x25519_progress progress);

#endif
