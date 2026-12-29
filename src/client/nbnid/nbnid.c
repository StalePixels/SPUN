#include <arch/zxn.h>
#include <arch/zxn/esxdos.h>
#include <arch/zxn/sysvar.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <z80.h>

#include "../../vendor/NBNtools/clients/common/uart.h"
#include "../crypto/hex.h"
#include "../keyfile/keyfile.h"
#include "../pair/errors.h"
#include "../pair/keys.h"
#include "../pair/link.h"
#include "../pair/pair.h"
#include "../pair/screen.h"
#include "messages.h"

#define UART_SELECT_BITS 0x40
#define FLAGS_NEW_KEY 0x20

extern unsigned char _z_page_table[];

static struct keyfile file;
static char text[KEYFILE_MAX + 1];
static uint8_t start_mmu6;
static uint8_t start_speed, start_uart, start_register, start_flags, start_key;

static const char help[] =
    ".nbnid         Show or pair\n"
    ".nbnid pair    Pair again\n"
    ".nbnid remove  Remove key\n"
    " -v            Version\n"
    " -h            Help\n";

// Runs on every exit, also one from inside NBNtools. The keys typed here are not for BASIC
static void shutdown(void) {
    link_close();
    screen_close();
    pair_forget();
    memset(&file, 0, sizeof(file));
    keys_settle();
    SYSVAR_LASTK = start_key;
    SYSVAR_FLAGS = (SYSVAR_FLAGS & ~FLAGS_NEW_KEY) | (start_flags & FLAGS_NEW_KEY);
    IO_UART_CONTROL = start_uart & UART_SELECT_BITS;
    ZXN_WRITE_REG(REG_TURBO_MODE, start_speed);
    ZXN_WRITE_MMU6(start_mmu6);
    IO_NEXTREG_REG = start_register;
}

static void show(void) {
    char id[KEYID_SIZE * 2 + 1];
    char *at;

    if(*file.display) {
        printf("User ");
        // Other bytes can be control codes for the screen
        for(at = file.display; *at; at++) putchar(*at < ' ' || *at > '~' ? '?' : *at);
        putchar('\n');
    }
    hex_write(id, file.id, KEYID_SIZE);
    printf("Key  %s\n", id);
}

static int pair_and_show(void) {
    int error = pair(&file, text);

    if(!error) {
        printf("Paired\n");
        show();
    }
    return error;
}

static bool ask_yes(void) {
    keys_settle();
    for(;;) {
        if(break_down() || !(z80_inp(0x7FFE) & 8)) return false;
        if(!(z80_inp(0xDFFE) & 16)) return true;
    }
}

static int remove_key(uint8_t found) {
    if(found == KEYFILE_NONE) return (int)err_no_key;
    if(found == KEYFILE_OK) show();
    printf("Remove key? y/n\n");
    if(!ask_yes()) return 0;
    errno = 0;
    esx_f_unlink(KEYFILE_PATH);
    if(errno) return errno;
    printf("Removed\n");
    return 0;
}

#ifdef __SDCC
// zsdcc warns about any main with arguments; the dotn crt passes argc and argv
#pragma disable_warning 323
#endif
int main(int argc, char **argv) {
    char *word = argc > 1 ? argv[1] : "";
    uint8_t found;

    if(argc > 2) return (int)err_invalid_option;
    if(!stricmp(word, "-v")) {
        printf(".nbnid " NBNID_VERSION "\n");
        return 0;
    }
    if(!stricmp(word, "-h")) {
        fputs(help, stdout);
        return 0;
    }
    if(*word && stricmp(word, "pair") && stricmp(word, "remove")) return (int)err_invalid_option;

    start_register = IO_NEXTREG_REG;
    start_speed = ZXN_READ_REG(REG_TURBO_MODE) & 3;
    start_uart = IO_UART_CONTROL;
    start_flags = SYSVAR_FLAGS;
    start_key = SYSVAR_LASTK;
    start_mmu6 = ZXN_READ_REG(REG_MMU6);
    atexit(shutdown);
    ZXN_WRITE_MMU6(_z_page_table[CRYPTO_BANK * 2]);
    ZXN_WRITE_REG(REG_TURBO_MODE, 3);
    IO_UART_CONTROL = 0;

    if(!stricmp(word, "pair")) return pair_and_show();

    found = keyfile_read(&file, text);
    if(!stricmp(word, "remove")) return remove_key(found);
    if(found == KEYFILE_NONE) return pair_and_show();
    if(found == KEYFILE_BAD) return (int)err_bad_keyfile;
    show();
    return 0;
}
