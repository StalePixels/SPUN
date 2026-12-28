#ifndef HEX_H
#define HEX_H

#include <stdbool.h>
#include <stdint.h>

// Reads 2 * bytes lower-case digits. False at the first character that is not one
bool hex_read(uint8_t *to, const char *from, uint8_t bytes);

// Writes 2 * bytes digits and a NUL
void hex_write(char *to, const uint8_t *from, uint8_t bytes);

#endif
