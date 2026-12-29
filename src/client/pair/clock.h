#ifndef CLOCK_H
#define CLOCK_H

#include <stdbool.h>
#include <stdint.h>

uint32_t clock_after(uint16_t seconds);
bool clock_past(uint32_t deadline);

#endif
