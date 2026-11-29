#include "../common/spun.h"
#include "gui.h"

// DOS_REF_XDPB is an M_P3DOS call, so NextZXOS has its tile area back for it, with the tilemap
// hidden meanwhile. Interrupts stay as the caller has them
unsigned int os_xdpb(unsigned char drive) __z88dk_fastcall {
    uint8_t tilemap;
    unsigned int result;

    if(!tilemapIn) return dos_xdpb(drive);
    tilemap = ZXN_READ_REG(0x6B);
    ZXN_NEXTREGA(0x6B, tilemap & 0x7F);
    tiles_give();
    result = dos_xdpb(drive);
    tiles_take();
    ZXN_NEXTREGA(0x6B, tilemap);
    return result;
}
