#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

// Serial 0 is the latest. An error leaves the message before it as it was
unsigned char *motd_load(void *serial) {
    unsigned char *error;

    if(serial) sprintf(nbnBuff, "SPMOTD %u\x0A", (uint16_t)serial);
    else strcpy(nbnBuff, "SPMOTD\x0A");
    if((error = _farWithPointer(BANK_NET, (far_ptr_fn_t)gui_motd, &motdReply))) return error;
    motd_wrap();
    return NULL;
}
