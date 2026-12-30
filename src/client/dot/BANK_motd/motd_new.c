#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_net/net.h"
#include "../BANK_net/reply.h"
#include "../BANK_ui/ui.h"
#include "motd.h"

static void *ask(void *data) {
    unsigned char *from;

    motdLatest = 0;
    strcpy(nbnBuff, "SPVARS\x0A");
    if(_farWithPointer(BANK_NET, (far_ptr_fn_t)gui_motd, &motdReply)) return data;

    vars_start();
    from = motdReply.text;
    NBN_IntsOff();
    NBN_PageIn();
    for(; motdReply.length; motdReply.length--) vars_byte(*from++);
    NBN_PageOut();
    NBN_IntsBack();
    vars_byte('\x0A');
    motdLatest = varsMotd;
    if(motdLatest) ini_load();
    return data;
}

// Not NULL when this machine has not shown the latest message. A server without SPVARS has none
unsigned char *motd_new(void) {
    os_call(BANK_MOTD, ask, NULL);
    return motdLatest > motdSaved ? date : NULL;
}
