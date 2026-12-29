#include <arch/zxn/esxdos.h>
#include <errno.h>
#include <string.h>

#include "../crypto/hex.h"
#include "keyfile.h"

#define NEW_PATH "C:/sys/nbnid.tmp"
#define OLD_PATH "C:/sys/nbnid.old"

static char *add(char *at, const char *from) {
    while(*from) *at++ = *from++;
    return at;
}

static int new_write(const struct keyfile *file, char *text) {
    uint8_t handle;
    uint16_t length;
    int error;
    char *at;

    at = add(text, "version=1\nid=");
    hex_write(at, file->id, KEYID_SIZE);
    at = add(at + KEYID_SIZE * 2, "\nkey=");
    hex_write(at, file->key, KEY_SIZE);
    at = add(at + KEY_SIZE * 2, "\ndisplay=");
    at = add(at, file->display);
    *at++ = '\n';
    length = at - text;

    errno = 0;
    handle = esx_f_open(NEW_PATH, ESX_MODE_WRITE | ESX_MODE_OPEN_CREAT_TRUNC);
    if(errno) return errno;
    if(esx_f_write(handle, text, length) != length && !errno) errno = ESX_ENOSPC;
    error = errno;
    errno = 0;
    esx_f_close(handle);
    return error ? error : errno;
}

// A rename does not replace a file, so the old one moves away first and comes back if the new one cannot take its place
int keyfile_write(const struct keyfile *file, char *text) {
    int error = new_write(file, text);
    bool had;

    memset(text, 0, KEYFILE_TEXT);
    if(!error) {
        esx_f_unlink(OLD_PATH);
        errno = 0;
        esx_f_rename(KEYFILE_PATH, OLD_PATH);
        had = !errno;
        if(had || errno == ESX_ENOENT) {
            errno = 0;
            esx_f_rename(NEW_PATH, KEYFILE_PATH);
            error = errno;
            if(had) {
                if(error) esx_f_rename(OLD_PATH, KEYFILE_PATH);
                else esx_f_unlink(OLD_PATH);
            }
        } else error = errno;
    }
    if(error) esx_f_unlink(NEW_PATH);
    return error;
}
