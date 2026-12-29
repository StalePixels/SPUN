#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_packages/install.h"
#include "app.h"

static const struct modal_button confirmButtons[] = { { 'i', "Install", INK_GREEN }, { 'c', "Cancel", INK_RED } };

static const struct modal_button suggestButtons[] = { { 'y', "Yes", INK_GREEN }, { 'n', "No", INK_YELLOW }, { 'c', "Cancel", INK_RED } };
#define SUGGEST_YES     0
#define SUGGEST_CANCEL  2

// The NextZXOS browser cannot tell SPACE from BREAK, so the choice is confirmed. It draws its
// own screen and leaves the tilemap empty, so the title and the page are drawn again. It gives back what went wrong, or NULL
unsigned char *app_install(void) {
    unsigned char head[GUI_COLUMNS];
    unsigned char latestVersion[sizeof(version)];
    unsigned char *lines[3];
    unsigned char *error;
    bool suggested = false;
    uint8_t choice;

    error = os_call(BANK_PACKAGES, (far_ptr_fn_t)install_check, appid);
    strcpy(latestVersion, version);
    sprintf(head, "Install %s %s to:", title, latestVersion);
    lines[0] = head;
    lines[1] = installDir;
    lines[2] = (unsigned char *)"";
    if(!error && installCase == INSTALL_NEW && *suggestDir) {
        sprintf(installDir, "C:%s", suggestDir);
        choice = modal_ask((const unsigned char *)"Install", lines, 3, suggestButtons, 3);
        if(choice == SUGGEST_CANCEL) {
            app_show(false);
            return NULL;
        }
        suggested = choice == SUGGEST_YES;
    }
    if(!error && installCase == INSTALL_NEW && !suggested) {
        while(in_test_key()) intrinsic_halt();
        gui_suspend();
        choose_dir();
        gui_resume();
    }
    title_draw();
    app_show(false);
    if(error) {
        message_show(error);
        return error;
    }

    if(suggested) {
        error = os_call(BANK_PACKAGES, (far_ptr_fn_t)dir_make, NULL);
    } else if(installCase != INSTALL_UPDATE) {
        if(installCase == INSTALL_AGAIN) {
            sprintf(head, "%s %s is installed in:", title, latestVersion);
            lines[2] = (unsigned char *)"Install it again?";
        }
        if(modal_ask((const unsigned char *)"Install", lines, 3, confirmButtons, 2) != 0) {
            app_show(false);
            return NULL;
        }
    }

    if(!offered) tm_blank(0, HINT_ROW, GUI_COLUMNS, ATTR_TEXT);
    tm_blank(0, BUTTON_ROW, GUI_COLUMNS, ATTR_TEXT);
    if(!error) error = os_call(BANK_PACKAGES, (far_ptr_fn_t)gui_install, appid);
    app_show(false);
    if(error) {
        message_show(error);
        return error;
    }
    if(depWarning) message_show(depWarning);
    tm_text(1, STATUS_ROW, (const unsigned char *)"Installed to", ATTR_TEXT);
    tm_cut(14, STATUS_ROW, installDir, GUI_COLUMNS - 15, ATTR_TEXT);
    return depWarning;
}
