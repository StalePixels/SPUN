#ifndef SPUN_MOTD_H
#define SPUN_MOTD_H

#include <stdint.h>
#include <stdbool.h>

#define MOTD_LENGTH     4000
#define MOTD_ROWS       18
#define MOTD_TEXT_COL   BOX_TEXT_COL
#define MOTD_SCROLL_COL (MOTD_TEXT_COL + MODAL_TEXT)

// The states of vars_byte: below VARS_VALUE the characters of varsKey that matched, then the value, a value that is
// not a serial, and a line with another key
#define VARS_VALUE      5
#define VARS_BAD        6
#define VARS_OTHER      7

// The lines of the message as the viewer shows them, each ended by LF. Only a word that is cut adds a byte, one for
// each MODAL_TEXT of the message
extern unsigned char motdText[MOTD_LENGTH + MOTD_LENGTH / MODAL_TEXT + 2];
extern uint16_t motdLines;
extern uint16_t motdSaved;
extern const unsigned char varsKey[];
extern uint8_t varsState;
extern uint16_t varsMotd;

void vars_start(void);
void vars_byte(unsigned char chr) __z88dk_fastcall;
void ini_load(void);
void ini_save(uint16_t serial) __z88dk_fastcall;
void motd_wrap(void);
void motd_draw(unsigned char *line, uint16_t top);
unsigned char *motd_load(void *serial);
unsigned char *motd_new(void);
unsigned char *motd_show(void *serial);

#endif
