#include <string.h>

#include "derive.h"
#include "sha256.h"
#include "x25519.h"

static const char crockford[] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

static struct sha256 sha;
static uint8_t digest[SHA256_SIZE];

static void digest_of(const char *label, const uint8_t *shared, const uint8_t *next_public, const uint8_t *server_public) {
    sha256_init(&sha);
    sha256_update(&sha, label, strlen(label));
    sha256_update(&sha, shared, X25519_SIZE);
    sha256_update(&sha, next_public, X25519_SIZE);
    sha256_update(&sha, server_public, X25519_SIZE);
    sha256_final(&sha, digest);
}

void derive(struct pairing *pairing, const uint8_t *shared, const uint8_t *next_public, const uint8_t *server_public) {
    uint32_t bits;
    char *at;
    uint8_t i;

    digest_of("NBNID1 key", shared, next_public, server_public);
    memcpy(pairing->key, digest, KEY_SIZE);

    sha256_init(&sha);
    sha256_update(&sha, "NBNID1 id", 9);
    sha256_update(&sha, pairing->key, KEY_SIZE);
    sha256_final(&sha, digest);
    memcpy(pairing->id, digest, KEYID_SIZE);

    digest_of("NBNID1 check", shared, next_public, server_public);
    bits = ((uint32_t)digest[0] << 24) | ((uint32_t)digest[1] << 16) | ((uint32_t)digest[2] << 8) | digest[3];
    at = pairing->check;
    for(i = 0; i != 6; i++) {
        if(i == 3) *at++ = '-';
        *at++ = crockford[(uint8_t)(bits >> 27)];
        bits <<= 5;
    }
    *at = 0;
    memset(digest, 0, sizeof(digest));
}
