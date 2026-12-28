#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_packages/myapps.h"
#include "app.h"

void app_stop_updates(void) {
    unsigned char *error = os_call(BANK_PACKAGES, (far_ptr_fn_t)app_stop, appid);

    app_show(false);
    if(error) message_show(error);
    else tm_text(1, STATUS_ROW, (const unsigned char *)"Updates stopped", ATTR_TEXT);
}
