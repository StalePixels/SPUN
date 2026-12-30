#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_ui/ui.h"
#include "motd.h"
#include "ini.h"

uint16_t motdSaved;

// A card error only leaves the serial as it is, so the browser goes on. ini_save removes the file after its temp file
// is complete, so a temp file alone becomes the file
void ini_load(void) {
    uint8_t handle;
    uint16_t got;
    uint16_t at;

    errno = 0;
    handle = esxdos_f_open(INI_FILE, ESXDOS_MODE_R);
    if(errno == NOT_FOUND) {
        esx_f_rename(INI_TEMP, INI_FILE);
        errno = 0;
        handle = esxdos_f_open(INI_FILE, ESXDOS_MODE_R);
    }
    if(errno) return;

    vars_start();
    while(1) {
        got = esxdos_f_read(handle, nbnBuff, INI_CHUNK);
        if(errno || !got) break;
        for(at = 0; at != got; at++) vars_byte(nbnBuff[at]);
    }
    vars_byte('\x0A');
    esxdos_f_close(handle);
    if(varsMotd > motdSaved) motdSaved = varsMotd;
}
