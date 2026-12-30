#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/reply.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

#define MOTD_PREV       0
#define MOTD_NEXT       1
#define MOTD_CLOSE      2

// Frames a held key waits before it repeats, then between repeats
#define KEY_DELAY       20
#define KEY_REPEAT      3

static unsigned char *line;
static uint16_t top;

static void *save(void *data) {
    ini_save(motdReply.serial);
    return data;
}

static void labels(void) {
    sprintf(modal.title, "MOTD %s", date);
    strcpy(modal.labels[MOTD_PREV], "Prev");
    strcpy(modal.labels[MOTD_NEXT], "Next");
    strcpy(modal.labels[MOTD_CLOSE], "Close");
    modal.shortcuts[MOTD_PREV] = 'p';
    modal.shortcuts[MOTD_NEXT] = 'n';
    modal.shortcuts[MOTD_CLOSE] = 'c';
    modal.inks[MOTD_PREV] = motdReply.previous ? INK_CYAN : BUTTON_DIM;
    modal.inks[MOTD_NEXT] = motdReply.next ? INK_CYAN : BUTTON_DIM;
    modal.inks[MOTD_CLOSE] = INK_RED;
    modal.count = 3;
    modal.lineCount = 0;
    modal.height = MOTD_ROWS;
}

// The serial is saved only when the message is on the screen
static void show(void) {
    line = motdText;
    top = 0;
    motd_draw(line, top);
    if(motdReply.serial > motdSaved) os_call(BANK_MOTD, save, NULL);
}

static void scroll(bool down) __z88dk_fastcall {
    if(down) {
        if(top + MOTD_ROWS >= motdLines) return;
        while(*line++ != '\x0A');
        top++;
    } else {
        if(!top) return;
        line--;
        while(line != motdText && line[-1] != '\x0A') line--;
        top--;
    }
    motd_draw(line, top);
}

// A click on an arrow of the scrollbar is its key
static unsigned char arrow(void) {
    uint8_t row = (clickY >> 3) - (ULA_TILE_ROW + modal.top + 2);

    if(clickX >> 2 != MOTD_SCROLL_COL) return 0;
    if(!row) return KEY_UP;
    return row == MOTD_ROWS - 1 ? KEY_DOWN : 0;
}

// input_poll gives a held key once, so the repeat is here
static unsigned char event_wait(void) {
    static unsigned char held;
    static uint8_t frames;
    unsigned char event;

    while(1) {
        intrinsic_halt();
        event = input_poll();
        if(event) {
            held = event;
            frames = KEY_DELAY;
            return event;
        }
        if((held != KEY_UP && held != KEY_DOWN) || in_inkey() != held) {
            held = 0;
        } else if(!--frames) {
            frames = KEY_REPEAT;
            return held;
        }
    }
}

unsigned char *motd_show(void *serial) {
    unsigned char *error;
    uint8_t choice;

    if((error = os_call(BANK_MOTD, (far_ptr_fn_t)motd_load, serial))) return error;
    labels();
    _farWithPointer(BANK_UI, (far_ptr_fn_t)modal_open, &modal);
    show();

    while(1) {
        modal.event = event_wait();
        choice = (uint8_t)(uint16_t)_farWithPointer(BANK_UI, (far_ptr_fn_t)modal_choice, &modal);
        if(choice == MOTD_CLOSE || modal.event == KEY_EDIT) break;
        if(modal.event == ' ' && in_key_pressed(IN_KEY_SCANCODE_CAPS)) break;
        if(choice != ACTION_NONE) {
            serial = (void *)(choice == MOTD_PREV ? motdReply.previous : motdReply.next);
            if((error = os_call(BANK_MOTD, (far_ptr_fn_t)motd_load, serial))) break;
            labels();
            _farWithPointer(BANK_UI, (far_ptr_fn_t)modal_draw, &modal);
            show();
            continue;
        }
        if(modal.event == INPUT_CLICK) modal.event = arrow();
        if(modal.event == KEY_UP || modal.event == KEY_DOWN) scroll(modal.event == KEY_DOWN);
    }
    _farWithPointer(BANK_UI, (far_ptr_fn_t)modal_close, &modal);
    return error;
}
