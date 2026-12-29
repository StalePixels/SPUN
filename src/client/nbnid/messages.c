#include "messages.h"

// NextZXOS ends an error message at the character with bit 7 set
const char err_cancelled[] = "Cancelle" "\xE4";
const char err_expired[] = "Expire" "\xE4";
const char err_denied[] = "Denie" "\xE4";
const char err_refused[] = "Pairing faile" "\xE4";
const char err_lost[] = "Connection los" "\xF4";
const char err_no_wifi[] = "No WiFi repl" "\xF9";
const char err_server_key[] = "Bad server ke" "\xF9";
const char err_bad_reply[] = "Bad server repl" "\xF9";
const char err_bad_keyfile[] = "Bad key fil" "\xE5";
const char err_no_key[] = "No ke" "\xF9";
