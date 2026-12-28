#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_app/app.h"
#include "run.h"

// The quit key is let go before NextZXOS gets the keyboard back, so that it does not see it.
// pending is an event that the search field gave back, to act on before the next one is read
void gui_run(void) {
    unsigned char pending = 0;
    unsigned char event;
    uint8_t action = ACTION_NONE;

    gui_draw();
    *searchText = 0;
    *categorySlug = 0;
    categoriesShown = false;
    page = 1;
    listSel = 0;
    if(updateCount) updates_offer();
    if(missingCount) {
        _far(BANK_APP, (far_fn_t)missing_offer);
        gui_draw();
    }
    page_show();
    if(updateError) message_show(updateError);
    if(loginError) message_show(loginError);

    while(action != ACTION_QUIT) {
        if(pending) {
            event = pending;
            pending = 0;
        } else {
            intrinsic_halt();
            event = input_poll();
        }
        if(event == INPUT_CLICK) action = list_click();
        else if(event) action = list_key(event);
        else action = ACTION_NONE;
        if(categoriesShown || action == ACTION_CATEGORY) action = category_key(event, action);

        switch(action) {
            case ACTION_PREV:
                if(page > 1) {
                    page--;
                    listSel = 0;
                    page_show();
                }
                break;
            case ACTION_NEXT:
                if(page < totalPages) {
                    page++;
                    listSel = 0;
                    page_show();
                }
                break;
            case ACTION_SEARCH:
                pending = search_run();
                break;
            case ACTION_HELP:
                help_toggle();
                break;
            case ACTION_OPEN:
                if(app_open()) action = ACTION_QUIT;
                break;
            case ACTION_QUEUE:
                queue_open(false);
                break;
        }
        if(action == ACTION_QUIT && queueCount && !quit_ask()) action = ACTION_NONE;
    }

    while(in_test_key()) intrinsic_halt();
}
