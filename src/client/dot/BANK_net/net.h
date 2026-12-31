#ifndef SPUN_NET_H
#define SPUN_NET_H

#include <stdint.h>

struct motd_reply;

// Where gui_get puts a file in Layer 2: a thumbnail of width x height at x, y of 320x256 Layer 2,
// or with width 0 an NXI, whose palette goes to the Layer 2 palette and its pixels from the start of Layer 2
struct l2_target {
    uint8_t slot;
    uint8_t width;
    uint8_t height;
    uint8_t y;
    uint16_t x;
};

extern unsigned char categorySlug[17];
extern unsigned char entrySlug[17];
extern unsigned char entryName[33];

void net_open(void);
void net_close(void);
void net_again(void);
unsigned char *spun_find(char *text);
unsigned char *spun_info(char *id);
unsigned char *send_info(char *id) __z88dk_fastcall;
unsigned char *latest(char *id);
unsigned char *download(char *id);
void print_wrapped(unsigned char *text) __z88dk_fastcall;
unsigned char *page_request(unsigned char *text);
unsigned char *reply_next_app(void);
unsigned char *deps_next(unsigned char *id);
void line_send(void);

unsigned char *gui_app_at(uint16_t index);
unsigned char *gui_info(void);
unsigned char *gui_next_release(void);
unsigned char *gui_release_at(uint16_t index);
unsigned char *gui_clog(void);
unsigned char *gui_motd(struct motd_reply *reply);
uint16_t block_size(uint32_t size, uint32_t blocks);
unsigned char *gui_get(struct l2_target *target);
unsigned char *gui_categories(unsigned char *text);
unsigned char *gui_next_category(void);
unsigned char *gui_category_at(uint16_t index);

#endif
