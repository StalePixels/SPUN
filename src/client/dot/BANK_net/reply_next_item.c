#include "../common/spun.h"
#include "net.h"
#include "reply.h"

// item is in main memory, where the bank that asks can read it
unsigned char *reply_next_item(struct reply_item *item) {
    if(!reply_field()) return NULL;
    item->tag = replyTag;
    reply_text(item->text, sizeof(item->text));
    return item->text;
}
