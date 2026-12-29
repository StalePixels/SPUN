#ifndef ENTROPY_H
#define ENTROPY_H

#include <stdint.h>

#include "../crypto/sha256.h"

void entropy_seed(uint8_t seed[SHA256_SIZE]);

#endif
