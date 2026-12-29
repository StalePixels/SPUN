#ifndef PAIR_H
#define PAIR_H

#include "../keyfile/keyfile.h"

// 0 with the new key in file and on the card, an esxDOS error, or the address of a message. text is as in keyfile_write
int pair(struct keyfile *file, char *text);
void pair_forget(void);

#endif
