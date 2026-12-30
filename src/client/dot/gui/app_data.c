#include "../common/spun.h"
#include "gui.h"
#include "../BANK_net/net.h"
#include "../BANK_app/app.h"

uint16_t shotWidth[SLOTS];
uint32_t shotCrc[SLOTS * 2];
uint32_t cacheCrc[CACHE_SLOTS];
unsigned char categoryText[96];
uint16_t releaseCount;
uint8_t releaseRows;
unsigned char changelog[CHANGELOG_LENGTH + 1];
uint16_t updateCount;
uint8_t installCase;
uint8_t queueCount;
bool offered;
bool stopped;
unsigned char cardError[33];
struct motd_reply motdReply;
uint16_t motdLatest;
