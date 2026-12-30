#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_app/app.h"
#include "../BANK_ui/ui.h"
#include "../BANK_motd/motd.h"
#include "run.h"

// After apps_start: a new message, the updates, the missing apps, then the list with what went wrong
void offers_run(void) {
    if(_far(BANK_MOTD, (far_fn_t)motd_new)) {
        tm_blank(0, BUTTON_ROW, GUI_COLUMNS, ATTR_TEXT);
        _farWithPointer(BANK_MOTD, (far_ptr_fn_t)motd_show, (void *)motdLatest);
        gui_draw();
    }
    if(updateCount) updates_offer();
    if(missingCount) {
        _far(BANK_APP, (far_fn_t)missing_offer);
        gui_draw();
    }
    page_show();
    if(updateError) message_show(updateError);
    if(loginError) message_show(loginError);
}
