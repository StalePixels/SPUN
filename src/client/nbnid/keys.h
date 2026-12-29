#ifndef KEYS_H
#define KEYS_H

#include <stdbool.h>

bool key_down(void);
bool break_down(void);

// Waits for all keys to be up. False: BREAK was down
bool keys_settle(void);
bool ask_yes(void);

#endif
