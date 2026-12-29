#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_app/app.h"
#include "run.h"

// After apps_start: the updates, the missing apps, then the list with what went wrong
void offers_run(void) {
    if(updateCount) updates_offer();
    if(missingCount) {
        _far(BANK_APP, (far_fn_t)missing_offer);
        gui_draw();
    }
    page_show();
    if(updateError) message_show(updateError);
    if(loginError) message_show(loginError);
}
