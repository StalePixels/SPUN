#include <string.h>

#include "../crypto/derive.h"
#include "../crypto/hex.h"
#include "../crypto/hmac.h"
#include "../crypto/x25519.h"
#include "clock.h"
#include "entropy.h"
#include "errors.h"
#include "keys.h"
#include "link.h"
#include "pair.h"
#include "protocol.h"
#include "screen.h"

// Time for the server's own Expired to arrive before this end gives up
#define GRACE_SECONDS 5
#define REPLY_SECONDS 30

static const uint8_t server_public[X25519_SIZE] = { NBNID_SERVER_KEY };

static uint8_t secret[X25519_SIZE];
static uint8_t next_public[X25519_SIZE];
static uint8_t shared[X25519_SIZE];
static struct pairing pairing;
static struct qr qr;
static uint16_t steps;
// WORKAROUND(z88dk bank-static-local-init): plain is a static inside talk(), which gets no bytes in a bank
static char nonce_text[13 + NONCE_HEX + 1] = "NBNID1 nbnid ";

static bool step_shown(void) {
    bar_set(++steps, 2 * X25519_STEPS);
    return !break_down();
}

static const char *key_make(void) {
    uint8_t outcome;

    bar_open("Making key");
    steps = 0;
    entropy_seed(secret);
    if(x25519(next_public, secret, x25519_base, step_shown) != X25519_OK) return err_cancelled;
    outcome = x25519(shared, secret, server_public, step_shown);
    if(outcome == X25519_STOPPED) return err_cancelled;
    if(outcome == X25519_ZERO) return err_server_key;
    derive(&pairing, shared, next_public, server_public);
    memset(secret, 0, sizeof(secret));
    memset(shared, 0, sizeof(shared));
    return NULL;
}

static const char *server_line(char **line, uint32_t deadline) {
    const char *error = link_line(line, deadline);

    if(error) return error;
    if(!strcmp(*line, "ERR Expired")) return err_expired;
    if(!strcmp(*line, "ERR Denied")) return err_denied;
    if(!strcmp(*line, "ERR Bad")) return err_refused;
    return NULL;
}

static const char *send_hex(const char *word, const uint8_t *bytes) {
    char text[5 + 64 + 2];

    strcpy(text, word);
    hex_write(text + 5, bytes, 32);
    text[69] = '\n';
    return link_send(text, 70);
}

static void qr_show(void) {
    char address[SCREEN_COLUMNS + 1];

    strcpy(address, NBNID_QR_HOST "/");
    strcat(address, qr.slug);
    screen_clear();
    qr_draw(&qr);
    text_centre(19, address);
    text_centre(21, pairing.check);
    text_centre(23, "BREAK Cancel");
}

static const char *talk(struct keyfile *file) {
    uint8_t mac[SHA256_SIZE];
    const char *error;
    char *line;
    uint32_t deadline;

    if((error = send_hex("PAIR ", next_public))) return error;
    if((error = server_line(&line, clock_after(REPLY_SECONDS)))) return error;
    if(!reply_qr(line, &qr)) return err_bad_reply;
    deadline = clock_after(qr.seconds + GRACE_SECONDS);
    qr_show();

    if((error = server_line(&line, deadline))) return error;
    if(!reply_nonce(line, nonce_text + 13)) return err_bad_reply;
    hmac_sha256(mac, pairing.key, KEY_SIZE, nonce_text, 13 + NONCE_HEX);
    if((error = send_hex("SIGN ", mac))) return error;
    if((error = server_line(&line, clock_after(REPLY_SECONDS)))) return error;
    return reply_ok(line, file->display) ? NULL : err_bad_reply;
}

int pair(struct keyfile *file, char *text) {
    const char *error;

    screen_open();
    error = key_make();
    if(!error) {
        screen_clear();
        text_centre(10, "Connecting");
        text_centre(23, "BREAK Cancel");
        error = link_open(NBNID_SERVER, NBNID_PORT);
    }
    if(!error) error = talk(file);
    link_close();
    if(!error) {
        memcpy(file->id, pairing.id, KEYID_SIZE);
        memcpy(file->key, pairing.key, KEY_SIZE);
    }
    pair_forget();
    screen_close();
    return error ? (int)error : keyfile_write(file, text);
}

void pair_forget(void) {
    memset(secret, 0, sizeof(secret));
    memset(shared, 0, sizeof(shared));
    memset(&pairing, 0, sizeof(pairing));
}
