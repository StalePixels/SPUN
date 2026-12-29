#include "../common/spun.h"
#include "../gui/gui.h"
#include "../../pair/link.h"
#include "../../pair/pair.h"
#include "login.h"

// The error of a card write has a number, and its text is NextZXOS's. message_show wants bit 7 set on its last letter
unsigned char *login_pair(void) {
    struct keyfile file;
    int error = pair(&file, nbnBuff);

    memset(&file, 0, sizeof(file));
    if(!error) return NULL;
    link_settle();
    if((uint16_t)error > 0xFF) return (unsigned char *)error;
    esx_m_geterr(error, cardError);
    cardError[strlen(cardError) - 1] |= 0x80;
    return cardError;
}
