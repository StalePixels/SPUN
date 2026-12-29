#ifdef __ZXNEXT
#include <arch/zxn/esxdos.h>
#define NO_FILE ESX_ENOENT
#else
#include "../../vendor/NBNtools/clients/common/platform.h"
#define NO_FILE ENOENT
#endif
#include <errno.h>
#include <string.h>

#include "../crypto/hex.h"
#include "keyfile.h"

static bool hex_exact(uint8_t *to, const char *from, uint8_t bytes) {
    return strlen(from) == bytes * 2 && hex_read(to, from, bytes);
}

// Lines with other names are for later versions of the format to add
static bool parse(struct keyfile *file, char *line) {
    char *end;
    char *value;
    uint8_t seen = 0;

    while(*line) {
        end = strchr(line, '\n');
        if(!end) return false;
        *end = 0;
        value = strchr(line, '=');
        if(!value) return false;
        *value++ = 0;
        if(!strcmp(line, "version")) {
            if(strcmp(value, "1")) return false;
            seen |= 1;
        } else if(!strcmp(line, "id")) {
            if(!hex_exact(file->id, value, KEYID_SIZE)) return false;
            seen |= 2;
        } else if(!strcmp(line, "key")) {
            if(!hex_exact(file->key, value, KEY_SIZE)) return false;
            seen |= 4;
        } else if(!strcmp(line, "display")) strncpy(file->display, value, DISPLAY_MAX);
        line = end + 1;
    }
    return seen == 7;
}

uint8_t keyfile_read(struct keyfile *file, char *text) {
    uint8_t handle;
    uint8_t outcome = KEYFILE_BAD;
    uint16_t length;

    memset(file->display, 0, sizeof(file->display));
    errno = 0;
    handle = esxdos_f_open(KEYFILE_PATH, ESXDOS_MODE_R);
    if(errno) {
        if(errno == NO_FILE) outcome = KEYFILE_NONE;
    } else {
        length = esxdos_f_read(handle, text, KEYFILE_MAX);
        if(!errno) {
            text[length] = 0;
            if(parse(file, text)) outcome = KEYFILE_OK;
        }
        esxdos_f_close(handle);
        memset(text, 0, KEYFILE_MAX + 1);
    }
    errno = 0;
    return outcome;
}
