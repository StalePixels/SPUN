#include <arch/zxn.h>
#include <arch/zxn/esxdos.h>
#include <arch/zxn/sysvar.h>
#include <string.h>

#include "entropy.h"

struct sample {
    uint8_t frames[3];
    uint16_t seed;
    uint8_t refresh;
    uint8_t line;
    struct dos_tm now;
};

static uint8_t refresh_register(void) __naked {
__asm
    ld a,r
    ld l,a
    ret
__endasm;
}

void entropy_seed(uint8_t seed[SHA256_SIZE]) {
    static struct sha256 pool;
    static struct sample sample;

    sample.refresh = refresh_register();
    sample.line = ZXN_READ_REG(REG_ACTIVE_VIDEO_LINE_L);
    memcpy(sample.frames, SYSVAR_FRAMES, 3);
    sample.seed = SYSVAR_SEED;
    esx_m_getdate(&sample.now);

    sha256_init(&pool);
    sha256_update(&pool, &sample, sizeof(sample));
    sha256_final(&pool, seed);
    memset(&sample, 0, sizeof(sample));
}
