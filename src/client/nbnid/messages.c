#include "messages.h"

// NextZXOS ends an error message at the character with bit 7 set
const char err_bad_keyfile[] = "Bad key fil" "\xE5";
const char err_no_key[] = "No ke" "\xF9";
