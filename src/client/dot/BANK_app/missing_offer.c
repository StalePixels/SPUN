#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_packages/myapps.h"
#include "../BANK_screen/screen.h"
#include "app.h"

// The page of appid and its Install. The list shows the last error, as after the updates
void app_offer(void) {
    unsigned char *error;

    relSel = 0;
    relTop = 0;
    app_show(true);
    if((error = app_install())) updateError = error;
}

void offers_end(void) {
    _far(BANK_SCREEN, (far_fn_t)layer2_off);
    tm_blank(0, TITLE_ROW + 1, GUI_COLUMNS * (BUTTON_ROW - TITLE_ROW - 1), ATTR_TEXT);
}

unsigned char *missing_offer(void) {
    while(os_call(BANK_PACKAGES, (far_ptr_fn_t)missing_next, appid)) app_offer();
    offers_end();
    return NULL;
}
