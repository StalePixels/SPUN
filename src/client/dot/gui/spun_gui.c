#include "../common/spun.h"
#include "gui.h"
#include "../BANK_gui/run.h"
#include "../BANK_screen/screen.h"
#include "../BANK_packages/myapps.h"

unsigned char searchText[SEARCH_LENGTH + 1];
unsigned char rowApps[LIST_ROWS][7];
bool rowInstalled[LIST_ROWS];

void spun_gui(void) {
    bool splashOn = !quiet;

    quiet = true;
    browser = true;
    _far(BANK_PACKAGES, (far_fn_t)apps_start);
    check_start_drive();
    gui_open();
    if(splashOn) _far(BANK_SCREEN, (far_fn_t)splash);
    _far(BANK_GUI, (far_fn_t)gui_run);
    gui_close();
}
