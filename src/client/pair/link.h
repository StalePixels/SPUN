#ifndef LINK_H
#define LINK_H

#include <stdbool.h>
#include <stdint.h>

// Each returns NULL, or the error message
const char *link_open(char *server, char *port);
const char *link_send(char *text, uint8_t length);

// The next line that the server sent, without its LF, or an error. The line stays valid until the next call
const char *link_line(char **line, uint32_t deadline);
void link_close(void);
void link_settle(void);

#endif
