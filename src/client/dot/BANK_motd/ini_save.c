#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_ui/ui.h"
#include "motd.h"
#include "ini.h"

static uint8_t out;
static uint8_t used;
static unsigned char last;
static bool failed;
static bool placed;

static void flush(void) {
    errno = 0;
    if(esxdos_f_write(out, nbnBuff + INI_CHUNK, used) != used || errno) failed = true;
    used = 0;
}

static void put(unsigned char chr) __z88dk_fastcall {
    nbnBuff[INI_CHUNK + used++] = last = chr;
    if(used == INI_CHUNK) flush();
}

static void put_key(uint8_t length) __z88dk_fastcall {
    uint8_t at;

    for(at = 0; at != length; at++) put(varsKey[at]);
}

static void put_serial(void) {
    unsigned char text[7];
    unsigned char *chr = text;

    if(placed) return;
    placed = true;
    put_key(VARS_VALUE);
    sprintf(text, "%u\x0A", motdSaved);
    while(*chr) put(*chr++);
}

// Every byte of the other lines stays. The start of a line waits until it is not varsKey
static void copy(unsigned char chr) __z88dk_fastcall {
    uint8_t before = varsState;

    vars_byte(chr);
    if(before == VARS_OTHER) {
        put(chr);
    } else if(before < VARS_VALUE) {
        if(varsState == VARS_VALUE) put_serial();
        if(varsState != before + 1) {
            put_key(before);
            put(chr);
        }
    }
}

// A card error leaves the file as it was, and the message shows again at the next start
void ini_save(uint16_t serial) __z88dk_fastcall {
    uint8_t in;
    uint16_t got = 0;
    uint16_t at;
    bool found;

    motdSaved = serial;
    errno = 0;
    in = esxdos_f_open(INI_FILE, ESXDOS_MODE_R);
    found = !errno;
    if(!found && errno != NOT_FOUND) return;
    errno = 0;
    out = esxdos_f_open(INI_TEMP, ESXDOS_MODE_W | ESXDOS_MODE_CT);
    failed = errno != 0;
    if(failed) {
        if(found) esxdos_f_close(in);
        return;
    }

    used = 0;
    last = '\x0A';
    placed = false;
    vars_start();
    if(found) {
        while(!failed) {
            errno = 0;
            got = esxdos_f_read(in, nbnBuff, INI_CHUNK);
            if(errno) failed = true;
            if(errno || !got) break;
            for(at = 0; at != got; at++) copy(nbnBuff[at]);
        }
        esxdos_f_close(in);
    }
    if(varsState < VARS_VALUE) put_key(varsState);
    if(last != '\x0A' && !placed) put('\x0A');
    put_serial();
    if(used) flush();
    errno = 0;
    esxdos_f_close(out);
    if(errno) failed = true;
    if(failed) {
        esxdos_f_unlink(INI_TEMP);
        return;
    }
    if(found) esxdos_f_unlink(INI_FILE);
    esx_f_rename(INI_TEMP, INI_FILE);
}
