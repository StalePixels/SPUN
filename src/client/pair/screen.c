#include <arch/zxn.h>
#include <arch/zxn/sysvar.h>
#include <stdbool.h>
#include <string.h>

#include "screen.h"

#define PIXELS ((uint8_t *)0x4000)
#define ATTRS ((uint8_t *)0x5800)
#define SCREEN_BYTES 6912
// Through MMU3, as this code can be in a bank at $C000
#define KEPT ((uint8_t *)0x6000)
#define BLACK_ON_WHITE 0x78

#define REG_ULA_SCROLL_X 0x26
#define REG_ULA_SCROLL_Y 0x27
#define REG_ULA_CONTROL 0x68
#define REG_DISPLAY_CONTROL 0x69
#define REG_TILEMAP_CONTROL 0x6B

#define BAR_ROW 12
#define BAR_LEFT 8
#define BAR_WIDTH 240

// The white square round the QR code, in pixels, with a quiet zone of 4 modules or more
#define QR_SPACE 152
#define QR_MODULE_MAX 5

// The physical page of DOTN_NUM_EXTRA (zpragma.inc)
extern unsigned char _z_extra_table[];

// In the z88dk library; the characters from space up
extern const uint8_t font_8x8_zx_system[];

static bool opened;
static uint8_t layers, palette, ula_x, ula_y, ula, display, tilemap;
static uint8_t bar_shown;

static void screen_copy(uint8_t *to, const uint8_t *from) {
    uint8_t mmu3 = ZXN_READ_REG(REG_MMU3);

    ZXN_WRITE_MMU3(_z_extra_table[0]);
    memcpy(to, from, SCREEN_BYTES);
    ZXN_WRITE_MMU3(mmu3);
}

// NextZXOS can show its command line on another layer or in another ULA mode
void screen_open(void) {
    layers = ZXN_READ_REG(REG_SPRITE_LAYER_SYSTEM);
    palette = ZXN_READ_REG(REG_PALETTE_CONTROL);
    ula_x = ZXN_READ_REG(REG_ULA_SCROLL_X);
    ula_y = ZXN_READ_REG(REG_ULA_SCROLL_Y);
    ula = ZXN_READ_REG(REG_ULA_CONTROL);
    display = ZXN_READ_REG(REG_DISPLAY_CONTROL);
    tilemap = ZXN_READ_REG(REG_TILEMAP_CONTROL);
    screen_copy(KEPT, PIXELS);
    opened = true;

    screen_clear();
    zx_border(7);
    ZXN_WRITE_REG(REG_TILEMAP_CONTROL, tilemap & 0x7F);
    ZXN_WRITE_REG(REG_DISPLAY_CONTROL, 0);
    ZXN_WRITE_REG(REG_ULA_CONTROL, ula & 0x10);
    ZXN_WRITE_REG(REG_ULA_SCROLL_Y, 0);
    ZXN_WRITE_REG(REG_ULA_SCROLL_X, 0);
    ZXN_WRITE_REG(REG_PALETTE_CONTROL, palette & 0xFE);
    ZXN_WRITE_REG(REG_SPRITE_LAYER_SYSTEM, 0);
}

void screen_close(void) {
    if(!opened) return;
    opened = false;
    screen_copy(PIXELS, KEPT);
    ZXN_WRITE_REG(REG_SPRITE_LAYER_SYSTEM, layers);
    ZXN_WRITE_REG(REG_PALETTE_CONTROL, palette);
    ZXN_WRITE_REG(REG_ULA_SCROLL_X, ula_x);
    ZXN_WRITE_REG(REG_ULA_SCROLL_Y, ula_y);
    ZXN_WRITE_REG(REG_ULA_CONTROL, ula);
    ZXN_WRITE_REG(REG_DISPLAY_CONTROL, display);
    ZXN_WRITE_REG(REG_TILEMAP_CONTROL, tilemap);
    zx_border((SYSVAR_BORDCR >> 3) & 7);
}

void screen_clear(void) {
    memset(PIXELS, 0, 6144);
    memset(ATTRS, BLACK_ON_WHITE, 768);
}

static uint8_t *pixel_at(uint8_t x, uint8_t y) {
    return PIXELS + (((uint16_t)(y & 0xC0) << 5) | ((uint16_t)(y & 7) << 8) | ((uint16_t)(y & 0x38) << 2) | (x >> 3));
}

static void text_at(uint8_t row, uint8_t column, const char *text) {
    const uint8_t *shape;
    uint8_t *at;
    uint8_t line;

    for(; *text && column != SCREEN_COLUMNS; text++, column++) {
        shape = font_8x8_zx_system + (uint16_t)(uint8_t)(*text - ' ') * 8;
        at = pixel_at(column << 3, row << 3);
        for(line = 8; line; line--, at += 256) *at = *shape++;
    }
}

void text_centre(uint8_t row, const char *text) {
    text_at(row, (SCREEN_COLUMNS - strlen(text)) >> 1, text);
}

static void column_fill(uint8_t x) {
    uint8_t *at = pixel_at(x, BAR_ROW * 8);
    uint8_t bit = 0x80 >> (x & 7);
    uint8_t line;

    for(line = 8; line; line--, at += 256) *at |= bit;
}

void bar_open(const char *label) {
    screen_clear();
    text_centre(BAR_ROW - 2, label);
    text_centre(23, "BREAK Cancel");
    memset(pixel_at(BAR_LEFT, BAR_ROW * 8 - 2), 0xFF, BAR_WIDTH / 8);
    memset(pixel_at(BAR_LEFT, BAR_ROW * 8 + 9), 0xFF, BAR_WIDTH / 8);
    bar_shown = 0;
}

void bar_set(uint16_t done, uint16_t total) {
    uint8_t width = (uint32_t)done * BAR_WIDTH / total;

    while(bar_shown < width) column_fill(BAR_LEFT + bar_shown++);
}

static void module_draw(uint8_t x, uint8_t y, uint8_t size) {
    uint8_t row, column;

    for(row = 0; row != size; row++) {
        for(column = 0; column != size; column++) {
            *pixel_at(x + column, y + row) |= 0x80 >> ((x + column) & 7);
        }
    }
}

void qr_draw(const struct qr *qr) {
    uint8_t module = QR_SPACE / (qr->size + 8);
    const uint8_t *row = qr->rows;
    uint8_t left, x, y, i, j;

    if(module > QR_MODULE_MAX) module = QR_MODULE_MAX;
    y = (QR_SPACE - module * qr->size) >> 1;
    left = y + ((256 - QR_SPACE) >> 1);

    for(i = 0; i != qr->size; i++, y += module, row += qr->stride) {
        for(j = 0, x = left; j != qr->size; j++, x += module) {
            if(row[j >> 3] & (0x80 >> (j & 7))) module_draw(x, y, module);
        }
    }
}
