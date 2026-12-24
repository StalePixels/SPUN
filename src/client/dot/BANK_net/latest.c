#include "../common/spun.h"
#include "net.h"
#include "reply.h"

// SPINFO lists the releases newest first, so the first on page 1 is the latest. page can be
// the GUI list's, so it is kept
unsigned char *latest(char *id) {
    unsigned char *error;
    uint16_t askedPage = page;

    page = 1;
    error = send_info(id);
    page = askedPage;
    if(error) return error;

    while(reply_field()) {
        if(replyTag != TAG_RELEASE) continue;
        reply_release();
        return NULL;
    }
    return err_no_release;
}
