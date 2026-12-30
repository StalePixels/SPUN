#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

unsigned char motdText[MOTD_LENGTH + MOTD_LENGTH / MODAL_TEXT + 2];
uint16_t motdLines;

// The rule of BANK_app/text_wrap.c. The reply is still in the block, which is paged over the screen
void motd_wrap(void) {
    unsigned char *from = motdReply.text;
    unsigned char *to = motdText;
    unsigned char *space = NULL;
    uint16_t left = motdReply.length > MOTD_LENGTH ? MOTD_LENGTH : motdReply.length;
    uint8_t column = 0;
    unsigned char chr;

    motdLines = 0;
    NBN_IntsOff();
    NBN_PageIn();
    for(; left; left--) {
        chr = *from++;
        if(chr < ' ' && chr != '\x0A') continue;
        if(column == MODAL_TEXT) {
            if(chr == ' ') {
                chr = '\x0A';
            } else if(chr != '\x0A') {
                motdLines++;
                if(space) {
                    *space = '\x0A';
                    column = to - space - 1;
                } else {
                    *to++ = '\x0A';
                    column = 0;
                }
                space = NULL;
            }
        }
        if(chr == ' ' && column) space = to;
        *to++ = chr;
        column++;
        if(chr == '\x0A') {
            motdLines++;
            column = 0;
            space = NULL;
        }
    }
    NBN_PageOut();
    NBN_IntsBack();
    if(column) {
        *to++ = '\x0A';
        motdLines++;
    }
    *to = 0;
}
