#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_app/app.h"
#include "run.h"

static const struct modal_button quitButtons[] = { { 'i', "Install", INK_GREEN }, { 'q', "Quit", INK_YELLOW }, { 'c', "Cancel", INK_RED } };

static void list_back(void) {
    tm_blank(0, TITLE_ROW + 1, GUI_COLUMNS * (BUTTON_ROW - TITLE_ROW - 1), ATTR_TEXT);
    gui_draw();
    page_show();
}

// Shows the queue, or installs it at once; the list then shows the last error
void queue_open(bool install) {
    updateError = NULL;
    _far(BANK_APP, install ? (far_fn_t)queue_install : (far_fn_t)queue_run);
    list_back();
    if(updateError) message_show(updateError);
}

// Quit would lose the queue. False: stay
bool quit_ask(void) {
    unsigned char text[40];
    unsigned char *line = text;
    uint8_t choice;

    if(queueCount == 1) strcpy(text, "1 app is waiting in the queue.");
    else sprintf(text, "%u apps are waiting in the queue.", queueCount);
    choice = modal_ask((const unsigned char *)"Quit", &line, 1, quitButtons, 3);
    if(choice == 1) return true;
    if(choice == 0) queue_open(true);
    else list_back();
    return false;
}
