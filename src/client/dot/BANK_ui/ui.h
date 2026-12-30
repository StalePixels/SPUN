#ifndef SPUN_UI_H
#define SPUN_UI_H

#include <stdint.h>
#include <stdbool.h>

struct modal;

// ULA character cells of the box; the ULA's cell x is tilemap columns 8 + 2x and 9 + 2x, its row y tilemap row 4 + y
#define BOX_LEFT        1
#define BOX_RIGHT       30
#define BOX_WIDTH       (BOX_RIGHT - BOX_LEFT + 1)
#define BOX_COL         (8 + 2 * BOX_LEFT)
#define BOX_COLUMNS     (2 * BOX_WIDTH)
#define BOX_TEXT_COL    (BOX_COL + 2)
// The title bar, an empty row, the text, an empty row, the buttons and the bottom of the frame
#define BOX_ROWS_MORE   5
#define BOX_ROWS_MAX    ULA_ROWS
#define ULA_ROWS        24
#define ULA_TILE_ROW    4

// ULA attributes: BRIGHT, then paper and ink in Spectrum colours
#define ULA_BAR         0x47
#define ULA_BRIGHT      0x40
#define ULA_FRAME       0x78
// Only the BRIGHT colours show, so a dim label is blue
#define ULA_DIM         0x41

uint8_t modal_run(struct modal *modal);
void modal_open(struct modal *modal);
void modal_draw(struct modal *modal);
uint16_t modal_choice(struct modal *modal);
void modal_close(struct modal *modal);
void box_draw(unsigned char *title, uint8_t top, uint8_t rows);
void box_erase(uint8_t top, uint8_t rows);
void ula_text(uint8_t x, uint8_t y, unsigned char *text);
void ula_button(uint8_t x, uint8_t y, unsigned char *label, unsigned char shortcut, uint8_t ink);
uint8_t ula_button_at(struct modal *modal);

#endif
