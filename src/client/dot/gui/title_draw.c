#include "../common/spun.h"
#include "gui.h"
#include "../BANK_gui/run.h"

#define MOTD_COL        (GUI_COLUMNS - 16)
#define LOGIN_COL       (GUI_COLUMNS - 8)
#define LOGGED_IN_COL   (GUI_COLUMNS - 10)

const struct gui_button titleButtons[] = {
    { ACTION_MOTD, MOTD_COL, TITLE_ROW, 'm', "MOTD" },
#ifdef SPUN_PAIR
    { ACTION_LOGIN, LOGIN_COL, TITLE_ROW, 'l', "Log In" },
#endif
};
const uint8_t titleButtonCount = sizeof(titleButtons) / sizeof(titleButtons[0]);

// The right-hand end of the title bar. Only the list acts on the buttons; everywhere else they are dim
void login_draw(bool live) __z88dk_fastcall {
    button_draw(&titleButtons[0]);
    if(!live || !motdLatest) tm_attr(MOTD_COL, TITLE_ROW, LOGGED_IN_COL - MOTD_COL, ATTR_BAR_DIM);
    tm_blank(LOGGED_IN_COL, TITLE_ROW, GUI_COLUMNS - LOGGED_IN_COL, ATTR_BAR);
    if(loggedIn) {
        tm_text(LOGGED_IN_COL, TITLE_ROW, (const unsigned char *)"Logged In", ATTR_BAR);
        return;
    }
#ifdef SPUN_PAIR
    button_draw(&titleButtons[1]);
    if(!live) tm_attr(LOGIN_COL, TITLE_ROW, GUI_COLUMNS - LOGIN_COL, ATTR_BAR_DIM);
#endif
}

void title_draw(void) {
    tm_blank(0, TITLE_ROW, GUI_COLUMNS, ATTR_BAR);
    tm_text(1, TITLE_ROW, (const unsigned char *)SPUN_DISPLAY " " SPUN_VERSION, ATTR_BAR);
    login_draw(false);
}
