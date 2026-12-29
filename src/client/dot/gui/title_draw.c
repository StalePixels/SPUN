#include "../common/spun.h"
#include "gui.h"
#include "../BANK_gui/run.h"

#define LOGIN_COL       (GUI_COLUMNS - 8)
#define LOGGED_IN_COL   (GUI_COLUMNS - 10)

#ifdef SPUN_PAIR
const struct gui_button loginButton = { ACTION_LOGIN, LOGIN_COL, TITLE_ROW, 'l', "Log In" };
#endif

// The right-hand end of the title bar. Only the list acts on the button; everywhere else it is dim
void login_draw(bool live) __z88dk_fastcall {
    tm_blank(LOGGED_IN_COL, TITLE_ROW, GUI_COLUMNS - LOGGED_IN_COL, ATTR_BAR);
    if(loggedIn) {
        tm_text(LOGGED_IN_COL, TITLE_ROW, (const unsigned char *)"Logged In", ATTR_BAR);
        return;
    }
#ifdef SPUN_PAIR
    button_draw(&loginButton);
    if(!live) tm_attr(LOGIN_COL, TITLE_ROW, GUI_COLUMNS - LOGIN_COL, ATTR_BAR_DIM);
#else
    (void)live;
#endif
}

void title_draw(void) {
    tm_blank(0, TITLE_ROW, GUI_COLUMNS, ATTR_BAR);
    tm_text(1, TITLE_ROW, (const unsigned char *)SPUN_DISPLAY " " SPUN_VERSION, ATTR_BAR);
    login_draw(false);
}
