#include "common/spun.h"
#include "BANK_net/net.h"
#include "BANK_packages/catalogue.h"
#include "BANK_packages/install.h"
#include "BANK_packages/usage.h"
#include "BANK_packages/myapps.h"
#include "BANK_login/login.h"
#include "gui/gui.h"

#ifdef __ZXNEXT
unsigned char old_cpu_speed;
static uint8_t startMmu2;
static uint8_t startMmu3;
bool restarting;
static bool restarted;
static unsigned char ownFile[] = "C:/dot/" SPUN_NAME;

extern bool restart_arm(unsigned char *file) __z88dk_fastcall;
extern bool restart_seen(void);

extern unsigned char fileTypes[];
extern unsigned char browserHelp[];
#endif

char *netServer;
char *netPort;
uint16_t page = 1;
uint16_t totalItems;
uint16_t totalPages;
uint32_t counter;
unsigned char username[17];
unsigned char title[33];
unsigned char appid[7];
uint16_t serial;
unsigned char version[17];
uint32_t downloads;
unsigned char description[257];
unsigned char date[11];
unsigned char installDir[256];
unsigned char suggestDir[65];
unsigned char zipPath[24];
bool getInstalled;
bool downloading;
bool quiet;
unsigned char *updateError;
uint8_t dependsCount;
uint32_t minCore;
bool overwriteAll;
bool savedAuto;
bool keepGoing;
unsigned char *depWarning;
unsigned char parentDir[256];
bool loggedIn;
unsigned char *loginError;
bool browser;
uint16_t missingCount;
#ifdef SPUN_SELF_REPAIR
char *getName;
#endif

static unsigned char defaultServer[] = SPUN_SERVER;
static unsigned char defaultPort[] = SPUN_PORT;
static unsigned char updateId[] = SPUN_UPDATE_ID;
static uint8_t customServer = 0;
static uint8_t customPort = 0;
static uint8_t commandArg = 0;
static uint8_t valueArg = 0;
static uint8_t pageArg = 0;

// An exit in the middle of a block read leaves another page over the screen and BASIC's
// system variables at $4000, so the ULA's pages go back first; NextZXOS's own mapping goes back last.
// An exit during a CLI progress line ends that line, so the error starts on a line of its own.
// A download cut short, for example by a lost connection, leaves no part of its zip.
// A restarted .spun does not restart again, so an update that does not take cannot loop
static void shutdown(void) {
#ifdef __ZXNEXT
    NBN_PageOut();
    gui_end();
    progress_end();
#endif
    _far(BANK_NET, (far_fn_t)net_close);
    if(file_out) esxdos_f_close(file_out);
    if(downloading) esxdos_f_unlink(zipPath);
    if(file_in) esxdos_f_close(file_in);
    NBN_Free();

#ifdef __ZXNEXT
    zx_border((SYSVAR_BORDCR >> 3) & 7);
    ZXN_NEXTREGA(REG_TURBO_MODE, old_cpu_speed);
    ZXN_WRITE_MMU2(startMmu2);
    ZXN_WRITE_MMU3(startMmu3);
    if(restarting && (restarted || !restart_arm(ownFile))) {
        printf("Please restart " SPUN_DISPLAY " to resume\n");
    }
#endif
}

unsigned char *fail(unsigned char *error) {
    if(!keepGoing) NBN_Fail(error);
    return error;
}

static void usage(unsigned char *error) __z88dk_fastcall {
    _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)help_and_exit, error);
}

#ifdef __ZXNEXT
// As .CD does it: the directory, then the drive, which BASIC keeps in LODDRV and SAVDRV
static void enter_install_dir(void) {
    uint8_t drive = installDir[0] & ~0x20;

    errno = 0;
    esx_f_chdir(installDir);
    file_check();
    if(installDir[1] != ':') return;

    if((int16_t)esx_m_dosversion() > 0) {
        errno = 0;
        esx_dos_set_drive(drive);
        if(errno) NBN_Fail(err_drive);
        SYSVAR_LODDRV = drive;
        SYSVAR_SAVDRV = drive;
    } else {
        errno = 0;
        esx_m_setdrv(((drive - 'A') << 3) + 1);
        file_check();
    }
}
#endif

#ifdef __ZXNEXT
// A +3DOS filespec is [user number][drive letter]:path, which F_GETCWD gives for a +3DOS drive.
// A path with no drive is on the current one
static uint8_t path_drive(const unsigned char *path) {
    while(isdigit(*path)) path++;
    if(isalpha(path[0]) && path[1] == ':') return toupper(path[0]);
    return 'A' + (esx_m_getdrv() >> 3);
}

// A drive's type does not change while .spun runs, and with the GUI open each ask hides the
// tilemap, so the last drive that passed is not asked again
static uint8_t driveChecked;

// A +3DOS drive, such as the RAMdisk or a .P3D or .DSK image, has no directories, so nothing
// can be installed there
unsigned char *drive_error(void) {
    uint8_t drive = path_drive(installDir);
    unsigned int p3dos;

    if(drive == driveChecked) return NULL;
    p3dos = os_xdpb(drive);
    if(p3dos == 0xffff) return err_browser;
    if(p3dos) return err_no_directories;
    driveChecked = drive;
    return NULL;
}

void check_install_drive(void) {
    unsigned char *error = drive_error();

    if(error) NBN_Fail(error);
}

// Before the GUI opens the ask needs no swap of the tile area. A drive that fails is only not kept
void check_start_drive(void) {
    uint8_t drive = 'A' + (esx_m_getdrv() >> 3);

    if(!os_xdpb(drive)) driveChecked = drive;
}

// Only a directory is wanted, so the file type list is empty. The start directory is put back,
// so .spun ends where it started unless an install succeeds. It is kept in nbnBuff, which is
// free between latest() and download(), the only time this runs
bool choose_dir(void) {
    errno = 0;
    esx_f_getcwd(nbnBuff);
    file_check();

    esx_ide_browser(ESX_BROWSERCAP_MKDIR, fileTypes, browserHelp, NULL, NULL);
    if(errno) NBN_Fail(err_browser);

    esx_f_getcwd(installDir);
    file_check();
    esx_f_chdir(nbnBuff);
    file_check();
    check_install_drive();
    return true;
}
#else
static void make_dir(void) {
    errno = 0;
    if(card_mkdir(installDir)) return;
    printf("Could not create:\n %s\n", installDir);
    exit(errno);
}

bool choose_dir(void) {
    unsigned char *at;
    size_t length;

    printf("Install directory: ");
    fflush(stdout);
    if(!fgets(installDir, sizeof(installDir), stdin)) return false;

    length = strcspn(installDir, "\r\n");
    if(installDir[length] == 0 && !feof(stdin)) NBN_Fail(err_bad_directory);
    installDir[length] = 0;
    if(installDir[0] != '/') NBN_Fail(err_bad_directory);

    for(at = installDir + 1; *at; at++) {
        if(*at != '/') continue;
        *at = 0;
        make_dir();
        *at = '/';
    }
    make_dir();
    return true;
}
#endif

#ifdef __ZXNEXT
static unsigned char coreError[64];
#endif

// The refusal is in main memory, where NextZXOS and the GUI read it, with bit 7 set on its last letter
unsigned char *core_check(unsigned char *name, uint32_t need) {
#ifdef __ZXNEXT
    uint8_t major = ZXN_READ_REG(REG_VERSION);
    uint32_t core = ((uint32_t)(major >> 4) << 16) | ((uint16_t)(major & 0x0F) << 8) | ZXN_READ_REG(REG_SUB_VERSION);
    int length;

    if(core >= need) return NULL;
    length = sprintf(coreError, "%s needs core %u.%02u.%02u", name, (uint8_t)(need >> 16), (uint8_t)(need >> 8), (uint8_t)need);
    coreError[length - 1] |= 0x80;
    return coreError;
#else
    return NULL;
#endif
}

#ifdef __ZXNEXT
// NextZXOS keeps a dot command's own file open, which stops a get from deleting C:/dot/spun.
// By main() the loader has read every bank, so .spun never needs it
static void own_file_close(void) {
    esx_f_close(esx_m_gethandle());
}
#endif

#ifdef __SDCC
// zsdcc warns about any main with arguments; the dotn crt passes argc and argv
#pragma disable_warning 323
#endif
int main(int argc, char** argv) {
    unsigned char *error;

#ifdef __ZXNEXT
    restarted = restart_seen();
#endif
    if(argc == 2 && stricmp(argv[1], "-v") == 0) {
        printf("." SPUN_NAME " " SPUN_VERSION "\n");
        exit(0);
    }

#ifdef __ZXNEXT
    own_file_close();
    startMmu2 = ZXN_READ_REG(REG_MMU0 + 2);
    startMmu3 = ZXN_READ_REG(REG_MMU0 + 3);
    old_cpu_speed = ZXN_READ_REG(REG_TURBO_MODE);

    ZXN_NEXTREG(REG_TURBO_MODE, 3);
#endif
    _far(BANK_PACKAGES, (far_fn_t)tmp_make);

    counter = 0;
    while(counter+1<argc) {
        counter=counter+1;

        if (stricmp(argv[counter], "-s") == 0) {
            if(counter+2>argc) {
                usage(err_bad_server);
            }
            counter++;

            customServer = counter;
        } else

        if (stricmp(argv[counter], "-p") == 0) {
            if(counter+2>argc) {
                usage(err_bad_port);
            }
            counter++;

            customPort = counter;
        } else

        if (stricmp(argv[counter], "-q") == 0) {
            quiet = true;
        } else

        if (argv[counter][0]=='-') {
            usage(err_invalid_option);
        } else

        if (!commandArg) {
            commandArg = counter;
        } else

        if (!valueArg) {
            valueArg = counter;
        } else

        if (!pageArg) {
            pageArg = counter;
        } else {
            usage(err_invalid_option);
        }
    }

    if(!commandArg) {
#ifdef __ZXNEXT
        if(ZXN_READ_REG(REG_VERSION) < 0x32) NBN_Fail(err_old_core);
#else
        usage(NULL);
#endif
    } else if (stricmp(argv[commandArg], "update") == 0) {
        if(valueArg) usage(err_invalid_option);
    } else {
        if(!valueArg || !*argv[valueArg]) {
            usage(err_invalid_option);
        }

        if (stricmp(argv[commandArg], "get") == 0) {
            if(pageArg) usage(err_invalid_option);
        } else if (stricmp(argv[commandArg], "find") != 0 && stricmp(argv[commandArg], "info") != 0) {
            usage(err_invalid_option);
        }

        if (stricmp(argv[commandArg], "find") != 0) {
            for(char *chr = argv[valueArg]; *chr; chr++) *chr = tolower(*chr);
        }
    }

    if(pageArg) _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)parse_page, argv[pageArg]);

    if(commandArg && stricmp(argv[commandArg], "update") == 0) {
        if(!_farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)check_catalogue, NULL) && !_far(BANK_LOGIN, (far_fn_t)login_key)) {
            if(!quiet) printf("No updates\n");
            exit(0);
        }
    }

    atexit(shutdown);
#ifdef __ZXNEXT
    if(!commandArg) ula_store();
#endif

    if(!NBN_Malloc()) NBN_Fail(err_no_memory);

    netServer = customServer ? argv[customServer] : (char *)defaultServer;
    netPort = customPort ? argv[customPort] : (char *)defaultPort;
    _far(BANK_NET, (far_fn_t)net_open);
#ifdef SPUN_SELF_REPAIR
    if(commandArg && stricmp(argv[commandArg], "get") == 0) getName = argv[valueArg];
#endif
    _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)self_update, updateId);

    if (commandArg && stricmp(argv[commandArg], "get") == 0) {
        _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)check_catalogue, argv[valueArg]);
        _far(BANK_PACKAGES, (far_fn_t)apps_login);
    }

#ifdef __ZXNEXT
    if(!commandArg) {
        spun_gui();
        exit(0);
    }
#endif

    if (stricmp(argv[commandArg], "find") == 0) {
        error = _farWithPointer(BANK_NET, (far_ptr_fn_t)spun_find, argv[valueArg]);
    } else if (stricmp(argv[commandArg], "info") == 0) {
        error = _farWithPointer(BANK_NET, (far_ptr_fn_t)spun_info, argv[valueArg]);
    } else if (stricmp(argv[commandArg], "update") == 0) {
#ifdef __ZXNEXT
        SYSVAR_SCRCT = 255;
#endif
        _far(BANK_PACKAGES, (far_fn_t)apps_login);
        _far(BANK_PACKAGES, (far_fn_t)apps_sync);
        error = _far(BANK_PACKAGES, (far_fn_t)spun_update);
        if(!error) _far(BANK_PACKAGES, (far_fn_t)spun_missing);
    } else {
#ifdef __ZXNEXT
        SYSVAR_SCRCT = 255;
#endif
        error = _farWithPointer(BANK_PACKAGES, (far_ptr_fn_t)spun_get, argv[valueArg]);
    }

    if(error) NBN_Fail(error);
#ifdef __ZXNEXT
    if(getInstalled) enter_install_dir();
#endif
    return 0;
}
