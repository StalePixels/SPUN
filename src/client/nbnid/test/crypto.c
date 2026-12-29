/* RFC 7748, FIPS 180 and RFC 4231 vectors, for z88dk-ticks. PART picks what one run checks. */
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "../../crypto/hmac.h"
#include "../../crypto/sha256.h"
#include "../../crypto/x25519.h"

static uint8_t out[32], want[32], k[32];
#if PART != 0 && PART != 3
static uint8_t u[32];
#endif
static uint8_t failed;

static uint8_t nibble(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }

static void hex(uint8_t *to, const char *from) {
    while(*from) { *to = nibble(*from++) << 4; *to++ |= nibble(*from++); }
}

#if PART < 5
static void check(const char *name, const char *expected) {
    bool ok;
    hex(want, expected);
    ok = memcmp(out, want, 32) == 0;
    if(!ok) failed++;
    printf("%s %s\n", ok ? "ok  " : "FAIL", name);
}

#endif

#if PART == 1 || PART > 4
static void truth(const char *name, bool ok) {
    if(!ok) failed++;
    printf("%s %s\n", ok ? "ok  " : "FAIL", name);
}
#endif

#if PART != 0
static uint16_t steps;
static uint16_t stop_at;

static bool step(void) { return ++steps != stop_at; }
#endif

#if PART == 0
static struct sha256 sha;
static uint8_t a50[131];

static void sha_of(const char *text) {
    sha256_init(&sha);
    sha256_update(&sha, text, strlen(text));
    sha256_final(&sha, out);
}
#endif

int main(void) {
#if PART == 0
    uint16_t i;

    sha_of("abc");
    check("FIPS 180 abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    sha_of("");
    check("SHA-256 empty", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    sha_of("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq");
    check("FIPS 180 448 bits", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    sha_of("abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu");
    check("FIPS 180 896 bits", "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1");

    memset(k, 0x0b, 20);
    hmac_sha256(out, k, 20, "Hi There", 8);
    check("RFC 4231 case 1", "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    hmac_sha256(out, (const uint8_t *)"Jefe", 4, "what do ya want for nothing?", 28);
    check("RFC 4231 case 2", "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    memset(k, 0xaa, 20);
    memset(a50, 0xdd, 50);
    hmac_sha256(out, k, 20, a50, 50);
    check("RFC 4231 case 3", "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe");
    for(i = 0; i != 25; i++) k[i] = i + 1;
    memset(a50, 0xcd, 50);
    hmac_sha256(out, k, 25, a50, 50);
    check("RFC 4231 case 4", "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b");
    memset(a50, 0xaa, 131);
    hmac_sha256(out, a50, 131, "Test Using Larger Than Block-Size Key - Hash Key First", 54);
    check("RFC 4231 case 6", "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");
    hmac_sha256(out, a50, 131, "This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.", 152);
    check("RFC 4231 case 7", "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2");
#elif PART == 1
    hex(k, "a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4");
    hex(u, "e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c");
    x25519(out, k, u, step);
    check("RFC 7748 5.2 vector 1", "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552");
    printf("steps %u\n", steps);
    truth("progress steps", steps == X25519_STEPS);
#elif PART == 2
    hex(k, "4b66e9d4d1b4673c5ad22691957d6af5c11b6421e0ea01d42ca4169e7918ba0d");
    hex(u, "e5210f12786811d3f4b7959d0538ae2c31dbe7106fc03c3efc4cd549c715a493");
    x25519(out, k, u, step);
    check("RFC 7748 5.2 vector 2, top bit set", "95cbde9476e8907d7aade45cb4b873f88b595a68799fa152e6f8f7647aac7957");
#elif PART == 3
    hex(k, "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
    x25519(out, k, x25519_base, step);
    check("RFC 7748 6.1 Alice public", "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
#elif PART == 4
    hex(k, "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
    hex(u, "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
    x25519(out, k, u, step);
    check("RFC 7748 6.1 shared secret", "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");
#elif PART == 5
    memset(k, 0x55, 32);
    memset(u, 0, 32);
    stop_at = 40;
    truth("stops", x25519(out, k, u, step) == X25519_STOPPED && steps == 40);
    stop_at = 0;
    truth("point 0 gives zero", x25519(out, k, u, step) == X25519_ZERO);
#elif PART == 6
    memset(k, 0x55, 32);
    hex(u, "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f");
    truth("point p gives zero", x25519(out, k, u, step) == X25519_ZERO);
#elif PART == 7
    memset(k, 0x55, 32);
    hex(u, "e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800");
    truth("low order point gives zero", x25519(out, k, u, step) == X25519_ZERO);
#endif
    printf("%s\n", failed ? "FAILED" : "PASSED");
    return failed;
}
