#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_login/login.h"
#include "../BANK_net/net.h"
#include "../BANK_packages/myapps.h"
#include "run.h"

#ifdef SPUN_PAIR
#define FLAGS_NEW_KEY 0x20

// The ESP has one link, so the one to SPUN closes for the pairing and opens again after it. The pairing
// needs NextZXOS's interrupt, for its clock, and the ULA. The keys typed there are not for BASIC
void login_open(void) {
    unsigned char *error;

    while(in_test_key()) intrinsic_halt();
    os_call(BANK_NET, (far_ptr_fn_t)net_close, NULL);
    gui_suspend();
    error = _far(BANK_LOGIN, (far_fn_t)login_pair);
    while(in_test_key()) intrinsic_halt();
    SYSVAR_FLAGS &= ~FLAGS_NEW_KEY;
    gui_resume();

    gui_draw();
    tm_text(1, STATUS_ROW, (const unsigned char *)"Loading", ATTR_TEXT);
    os_call(BANK_NET, (far_ptr_fn_t)net_open, NULL);
    if(error) {
        page_show();
        message_show(error);
        return;
    }

    updateError = NULL;
    loginError = NULL;
    os_call(BANK_PACKAGES, (far_ptr_fn_t)apps_start, NULL);
    title_draw();
    offers_run();
    if(!loggedIn && !loginError) message_show(err_not_logged_in);
}
#endif
