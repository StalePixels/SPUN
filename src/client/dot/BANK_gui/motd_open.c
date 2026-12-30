#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_ui/ui.h"
#include "../BANK_motd/motd.h"
#include "run.h"

// The latest message. When it is not public any more, the button goes dim
void motd_open(void) {
    unsigned char *error = _farWithPointer(BANK_MOTD, (far_ptr_fn_t)motd_show, NULL);

    if(!error) return;
    if(error == err_no_motd) motdLatest = 0;
    buttons_show();
    message_show(error);
}
