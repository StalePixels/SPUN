#include "../common/spun.h"
#include "gui.h"
#include "../BANK_gui/run.h"
#include "../BANK_screen/screen.h"
#include "../BANK_packages/catalogue.h"
#include "../BANK_packages/install.h"
#include "../BANK_packages/myapps.h"

unsigned char searchText[SEARCH_LENGTH + 1];
unsigned char rowApps[LIST_ROWS][7];
bool rowInstalled[LIST_ROWS];

void spun_gui(void) {
    bool splashOn = !quiet;
    bool any;

    quiet = true;
    browser = true;
    any = _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)check_catalogue, NULL) != NULL;
    _far(BANK_PACKAGES, (far_fn_t)apps_login);
    _far(BANK_PACKAGES, (far_fn_t)apps_sync);
    if(any) {
        updateCount = (uint16_t)_far(BANK_PACKAGES, (far_fn_t)updates_count);
    }
    check_start_drive();
    gui_open();
    if(splashOn) _far(BANK_SCREEN, (far_fn_t)splash);
    _far(BANK_GUI, (far_fn_t)gui_run);
    gui_close();
}
