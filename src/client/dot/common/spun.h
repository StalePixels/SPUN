#ifndef SPUN_H
#define SPUN_H

#ifndef __ZXNEXT
#include <inttypes.h>
#else
#include <z80.h>
#include <arch/zxn.h>
#include <intrinsic.h>
#include <arch/zxn/esxdos.h>
#include <arch/zxn/sysvar.h>
#include <input.h>
#endif

#include <ctype.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
#include <string.h>

#include "../help.h"
#include "../spun_messages.h"
#include "../../unzip/unzip.h"
#include "../../../vendor/NBNtools/clients/common/messages.h"
#include "../../../vendor/NBNtools/clients/common/util.h"
#include "../../../vendor/NBNtools/clients/common/uart.h"
#include "../../../vendor/NBNtools/clients/common/net.h"
#include "../../../vendor/NBNtools/clients/common/nbn.h"

#include "memory.h"
#include "file.h"

#ifndef __ZXNEXT
extern bool card_mkdir(const char *dir);

#define NOT_FOUND ENOENT
#define IO_ERROR EIO
#else
#define NOT_FOUND ESX_ENOENT
#define IO_ERROR ESX_EIO
#endif

#define SCREEN_WIDTH 32

// Shared by main and the banks, so it lives in main memory
extern char *netServer;
extern char *netPort;
extern uint16_t page;
extern uint16_t totalItems;
extern uint16_t totalPages;
extern uint32_t counter;
extern unsigned char username[17];
extern unsigned char title[33];
extern unsigned char appid[7];
extern uint16_t serial;
extern unsigned char version[17];
extern uint32_t downloads;
extern unsigned char installDir[256];
// The publisher's suggested install directory, without the drive; empty if there is none
extern unsigned char suggestDir[65];
extern unsigned char zipPath[24];
extern bool getInstalled;
extern bool downloading;
#ifdef __ZXNEXT
// .spun was updated, so its exit starts the new one with the same command line
extern bool restarting;
#endif
// The GUI's screen is not the ULA's, so .spun's lines of progress are not printed
extern bool quiet;
extern unsigned char *updateError;
// The dependency count of the app's latest release, from SPINFO
extern uint8_t dependsCount;
// The app's minimum core from SPINFO, (major << 16) | (minor << 8) | sub; 0 when it has none
extern uint32_t minCore;
// The overwrite answer "All" holds for the rest of a get, an install in the browser, or an update run
extern bool overwriteAll;
// "Auto" installs the missing apps: no confirmations, and existing files are overwritten
extern bool savedAuto;
// A fault in a dependency comes back as an error and does not end .spun, for the dependencies of .spun itself
extern bool keepGoing;
// Set when a dependency is not on SPUN; the browser shows it after the install or the update
extern unsigned char *depWarning;
// Where a new dependency with no suggested directory goes: the directory of the app that names it
extern unsigned char parentDir[256];
// This connection has a login (BANK_login). With no key file it is always false
extern bool loggedIn;
// err_login_refused when NBN:ID refused the key; the browser shows it on the list
extern unsigned char *loginError;
// No command was given, so .spun is the browser
extern bool browser;
// The apps in My Apps with no line in the catalogue that are still to be asked about
extern uint16_t missingCount;
#ifdef SPUN_SELF_REPAIR
// The app a get names, as typed; NULL for any other command
extern char *getName;
#endif

bool choose_dir(void);
unsigned char *core_check(unsigned char *name, uint32_t need);
unsigned char *fail(unsigned char *error);

#ifdef __ZXNEXT
unsigned char *drive_error(void);
void check_install_drive(void);
void check_start_drive(void);
void gui_end(void);
#else
#define drive_error() NULL
#define check_install_drive()
#define gui_end()
#define progress(stage, done, total, name)
#define progress_bytes(done, total, name)
#define progress_end()
#endif

#ifdef __ZXNEXT
extern unsigned char old_cpu_speed;
#endif

#endif
