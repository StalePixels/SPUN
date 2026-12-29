#ifndef PAIR_H
#define PAIR_H

#include "../keyfile/keyfile.h"

// 0 with the new key in file, an esxDOS error, or the address of a message
int pair(struct keyfile *file);
void pair_forget(void);

#endif
