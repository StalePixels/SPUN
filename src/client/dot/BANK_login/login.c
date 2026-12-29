#include "../common/spun.h"
#include "../../crypto/hex.h"
#include "../../crypto/hmac.h"
#include "../../keyfile/keyfile.h"
#include "../../crypto/sha256.h"
#include "../BANK_net/net.h"
#include "../BANK_net/reply.h"
#include "login.h"

static const char clientId[] = SPUN_NBNID_CLIENT_ID;
static struct keyfile key;

// A pointer, not a bool: a far call returns all of HL. A build with no client id never logs in
unsigned char *login_key(void) {
    return *clientId && keyfile_read(&key, nbnBuff) == KEYFILE_OK ? nbnBuff : NULL;
}

static unsigned char *sign(void) {
    struct reply_item nonce;
    uint8_t mac[SHA256_SIZE];
    unsigned char *error;

    strcpy(nbnBuff, "SPAUTH ");
    hex_write(nbnBuff + 7, key.id, KEYID_SIZE);
    strcat(nbnBuff, "\x0A");
    if((error = _far(BANK_NET, (far_fn_t)reply_request))) return error;
    if(!_farWithPointer(BANK_NET, (far_ptr_fn_t)reply_next_item, &nonce)) return err_server_error;
    if(nonce.tag != TAG_NONCE || strlen(nonce.text) != NONCE_LENGTH) return err_server_error;

    sprintf(nbnBuff, "NBNID1 %s %s", clientId, nonce.text);
    hmac_sha256(mac, key.key, KEY_SIZE, nbnBuff, strlen(nbnBuff));
    strcpy(nbnBuff, "SPSIGN ");
    hex_write(nbnBuff + 7, mac, SHA256_SIZE);
    strcat(nbnBuff, "\x0A");
    return _far(BANK_NET, (far_fn_t)reply_request);
}

// SPSIGN answers err_not_logged_in when the ESP opened a new connection after SPAUTH
unsigned char *login(void) {
    unsigned char *error;

    loggedIn = false;
    if(!login_key()) return NULL;
    if((error = sign()) == err_not_logged_in) error = sign();
    loggedIn = !error;
    return error;
}
