#include "../common/spun.h"
#include "../gui/gui.h"
#include "net.h"
#include "reply.h"

// SPVARS or SPMOTD, from nbnBuff. The list's reply must stay in the block for app_open, so this one goes after it.
// reply is in main memory
unsigned char *gui_motd(struct motd_reply *reply) {
    unsigned char *error;
    uint16_t listSize = replySize;

    nbnBlock += NBN_MAX_BLOCKSIZE;
    error = reply_request();
    if(!error) {
        memset(reply, 0, sizeof(*reply));
        while(reply_field()) {
            if(replyTag == TAG_SERIAL) reply->serial = reply_number();
            else if(replyTag == TAG_DATE) reply_text(date, sizeof(date));
            else if(replyTag == TAG_PREVIOUS) reply->previous = reply_number();
            else if(replyTag == TAG_NEXT) reply->next = reply_number();
            else if(replyTag == TAG_MOTD || replyTag == TAG_VARS) {
                reply->text = nbnBlock + replyValue;
                reply->length = replyLength;
            }
        }
    }
    nbnBlock -= NBN_MAX_BLOCKSIZE;
    replySize = listSize;
    return error;
}
