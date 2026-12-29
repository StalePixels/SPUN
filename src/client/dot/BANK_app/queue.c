#include "../common/spun.h"
#include "../gui/gui.h"
#include "app.h"

// As many as the screen shows
#define QUEUE_MAX       20
#define QUEUE_ROW       4

#define QUEUE_BACK      0
#define QUEUE_INSTALL   1
#define QUEUE_CLEAR      2

static unsigned char ids[QUEUE_MAX][7];
static unsigned char titles[QUEUE_MAX][33];

static const struct gui_button queueButtons[] = {
    { QUEUE_BACK, 1, BUTTON_ROW, 'b', "Back" },
    { QUEUE_INSTALL, 8, BUTTON_ROW, 'i', "Install" },
    { QUEUE_CLEAR, 18, BUTTON_ROW, 'c', "Clear" },
};

static void said(const unsigned char *text) {
    tm_blank(0, STATUS_ROW, GUI_COLUMNS, ATTR_TEXT);
    tm_text(1, STATUS_ROW, text, ATTR_TEXT);
}

// queueCount when appid is not in the queue
static uint8_t queue_at(void) {
    uint8_t at;

    for(at = 0; at != queueCount && strcmp(ids[at], appid); at++);
    return at;
}

bool queue_has(void) {
    return queue_at() != queueCount;
}

static void queue_drop(uint8_t at) {
    for(queueCount--; at != queueCount; at++) {
        strcpy(ids[at], ids[at + 1]);
        strcpy(titles[at], titles[at + 1]);
    }
}

void queue_toggle(void) {
    uint8_t at = queue_at();

    if(at == QUEUE_MAX) {
        said((const unsigned char *)"Queue full");
        return;
    }
    if(at == queueCount) {
        strcpy(ids[at], appid);
        strcpy(titles[at], title);
        queueCount++;
        said((const unsigned char *)"Queued");
    } else {
        queue_drop(at);
        said((const unsigned char *)"Unqueued");
    }
    buttons_draw(appButtonCount);
}

static void queue_draw(void) {
    uint8_t at;

    login_draw(false);
    tm_blank(0, TITLE_ROW + 1, GUI_COLUMNS * (BUTTON_ROW - TITLE_ROW), ATTR_TEXT);
    tm_text(1, QUEUE_ROW - 1, (const unsigned char *)"Queue", ATTR_KEY);
    for(at = 0; at != queueCount; at++) {
        tm_text(1, QUEUE_ROW + at, ids[at], ATTR_TEXT);
        tm_text(8, QUEUE_ROW + at, titles[at], ATTR_TEXT);
    }
    for(at = 0; at != sizeof(queueButtons) / sizeof(queueButtons[0]); at++) button_draw(&queueButtons[at]);
}

// Each app leaves the queue after its turn, installed or not. BREAK keeps the ones that had no turn,
// and the one whose dialog it closed
unsigned char *queue_install(void) {
    while(queueCount) {
        strcpy(appid, ids[0]);
        app_offer();
        if(stopped) break;
        queue_drop(0);
        if(break_held()) break;
    }
    offers_end();
    return NULL;
}

unsigned char *queue_run(void) {
    unsigned char event;
    uint8_t action;

    queue_draw();
    while(1) {
        intrinsic_halt();
        event = input_poll();
        if(!event) continue;
        if(event == KEY_EDIT) return NULL;
        action = event == INPUT_CLICK ? button_at(queueButtons, 3) : button_key(queueButtons, 3, event);
        if(action == QUEUE_BACK) return NULL;
        if(action == QUEUE_CLEAR) {
            queueCount = 0;
            return NULL;
        }
        if(action == QUEUE_INSTALL) {
            return queue_install();
        }
    }
}
