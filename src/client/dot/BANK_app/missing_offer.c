#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_packages/install.h"
#include "../BANK_packages/myapps.h"
#include "../BANK_screen/screen.h"
#include "app.h"

#define SAVED_NO        1
#define SAVED_AUTO      2

static const struct modal_button savedButtons[] = { { 'y', "Yes", INK_GREEN }, { 'n', "No", INK_RED }, { 'a', "Auto", INK_YELLOW } };

// False: BREAK while the page loaded, so the app is not installed
static bool page_offer(void) {
    relSel = 0;
    relTop = 0;
    offered = true;
    app_show(true);
    if(break_seen()) stopped = true;
    return !stopped;
}

// The page of appid and its Install. The list shows the last error, as after the updates
void app_offer(void) {
    unsigned char *error;

    if(!page_offer()) return;
    if((error = app_install())) updateError = error;
}

void offers_end(void) {
    offered = false;
    stopped = false;
    stopping = false;
    _far(BANK_SCREEN, (far_fn_t)layer2_off);
    tm_blank(0, TITLE_ROW + 1, GUI_COLUMNS * (BUTTON_ROW - TITLE_ROW - 1), ATTR_TEXT);
}

// The page of appid, as app_offer, and its install with no question, but for the directory of a new app that suggests none.
// An installed app stays where it is, and one that is up to date is not installed again
void app_auto(void) {
    unsigned char *error;

    if(!page_offer()) return;
    error = os_call(BANK_PACKAGES, (far_ptr_fn_t)install_check, appid);
    if(!error && installCase == INSTALL_NEW && !*suggestDir) {
        error = app_install();
    } else if(!error && installCase != INSTALL_AGAIN) {
        if(installCase == INSTALL_NEW) sprintf(installDir, "C:%s", suggestDir);
        error = os_call(BANK_PACKAGES, (far_ptr_fn_t)gui_install, appid);
        if(!error) error = depWarning;
    }
    if(error) updateError = error;
}

unsigned char *missing_offer(void) {
    unsigned char *line = (unsigned char *)"Install saved apps from server?";
    uint8_t choice;

    if(!os_call(BANK_PACKAGES, (far_ptr_fn_t)missing_next, appid)) return NULL;
    tm_blank(0, BUTTON_ROW, GUI_COLUMNS, ATTR_TEXT);
    choice = modal_ask((const unsigned char *)"My Apps", &line, 1, savedButtons, 3);
    if(choice == SAVED_NO) return NULL;

    savedAuto = choice == SAVED_AUTO;
    do {
        if(savedAuto) app_auto();
        else app_offer();
    } while(os_call(BANK_PACKAGES, (far_ptr_fn_t)missing_next, appid));
    savedAuto = false;
    offers_end();
    return NULL;
}
