#include "../common/spun.h"
#include "net.h"

// The size of the blocks of a GET, from its reply. The ESP opens a dropped connection again by itself, and the
// new one has the server's own size, not the one of net_open
uint16_t block_size(uint32_t size, uint32_t blocks) {
    return size / NBN_MAX_BLOCKSIZE == blocks ? NBN_MAX_BLOCKSIZE : nbnFileBlockSize;
}
