#include "../common/spun.h"
#include "../BANK_login/login.h"
#include "../BANK_net/net.h"
#include "../BANK_net/reply.h"
#include "catalogue.h"
#include "install.h"
#include "myapps.h"
#ifdef __ZXNEXT
#include "../gui/gui.h"
#endif

// The ids on one SPHAVE line, which the server reads up to 256 bytes of
#define HAVE_IDS 30
#define MISSING_MAX 500

static unsigned char missing[MISSING_MAX][6];
static uint16_t missingAt;

// Only a refused key has a message: with any other failure .spun works as with no key
unsigned char *apps_login(void) {
    if(_far(BANK_LOGIN, (far_fn_t)login) == err_login_refused) {
        loginError = err_login_refused;
        if(!browser) print_error(err_login_refused);
    }
    return NULL;
}

// The ESP opens a dropped connection again by itself, and the new one has no login
static unsigned char *app_command(const char *command, char *id) {
    unsigned char *error = err_not_logged_in;
    uint8_t tries = 2;

    while(loggedIn && tries--) {
        sprintf(nbnBuff, "%s %s\x0A", command, id);
        error = _far(BANK_NET, (far_fn_t)reply_request);
        if(error != err_not_logged_in) return error;
        if(tries) apps_login();
    }
    return error;
}

void app_add(char *id) __z88dk_fastcall {
    if(strcmp(id, selfApp)) app_command("SPADD", id);
}

// Whether Stop updates can be for this app: it has a line, and is not this build itself
unsigned char *app_stops(char *id) {
    return strcmp(id, selfApp) ? line_find(id) : NULL;
}

// With no key file only the line goes. With one the server must know, or the next login would offer the app again
unsigned char *app_stop(char *id) {
    unsigned char *error = NULL;

    if(!loggedIn && _far(BANK_LOGIN, (far_fn_t)login_key)) {
        loginError = NULL;
        apps_login();
        if(!loggedIn) return loginError ? loginError : err_not_logged_in;
    }
    if(loggedIn) error = app_command("SPSTOP", id);
    if(!error) line_drop(id);
    return error;
}

static unsigned char *have_send(void) {
    strcat(nbnBuff, "\x0A");
    return _far(BANK_NET, (far_fn_t)reply_request);
}

static unsigned char *have(void) {
    unsigned char *error = NULL;
    uint8_t count = 0;

    if(!open_in(catalogue)) return NULL;
    while(!error && next_line()) {
        if(!parse_entry() || !strcmp(entryApp, selfApp)) continue;
        if(!count) strcpy(nbnBuff, "SPHAVE");
        strcat(nbnBuff, " ");
        strcat(nbnBuff, entryApp);
        if(++count != HAVE_IDS) continue;
        error = have_send();
        count = 0;
    }
    close_in();
    if(!error && count) error = have_send();
    return error;
}

// reply_request gives a page only when all of it is here and its checksum is right. line_drop
// leaves the page as it is
static unsigned char *sync(void) {
    struct reply_item app;
    unsigned char *error;
    uint16_t at = 0;

    missingCount = 0;
    missingAt = 0;
    if((error = have())) return error;
    do {
        sprintf(nbnBuff, "SPSYNC %u\x0A", ++at);
        if((error = _far(BANK_NET, (far_fn_t)reply_request))) return error;
        _far(BANK_NET, (far_fn_t)reply_counts);
        while(_farWithPointer(BANK_NET, (far_ptr_fn_t)reply_next_item, &app)) {
            if(app.tag != TAG_REMOVED && app.tag != TAG_MISSING) continue;
            if(!strcmp(app.text, selfApp)) continue;
            if(app.tag == TAG_REMOVED) line_drop(app.text);
            else if(missingCount != MISSING_MAX) memcpy(missing[missingCount++], app.text, sizeof(missing[0]));
        }
    } while(at < totalPages);
    return NULL;
}

// A new connection has no list either, so it all starts again
unsigned char *apps_sync(void) {
    if(!loggedIn || sync() != err_not_logged_in) return NULL;
    apps_login();
    if(loggedIn) sync();
    return NULL;
}

// An app can have its line by now, as a dependency of an app before it. id is in main memory.
// BREAK in a dialog, or during the app before, ends the offer
unsigned char *missing_next(unsigned char *id) {
#ifdef __ZXNEXT
    if(stopped || break_seen()) missingCount = 0;
    // NextZXOS must not get the key
    if(stopping && !guiOpen) in_wait_nokey();
#endif
    while(missingCount) {
        missingCount--;
        memcpy(id, missing[missingAt++], sizeof(missing[0]));
        id[sizeof(missing[0])] = 0;
        check_catalogue(id);
        if(!installed) return id;
    }
    return NULL;
}

unsigned char *spun_missing(void) {
    unsigned char id[7];
    unsigned char *error;
    unsigned char answer;

    if(!missing_next(id)) return NULL;
    printf("Install saved apps from server? (y/n/a) ");
    // At the end of the input ask gives the last key
    answer = ask("yan");
    if(answer == 'n') return NULL;

    savedAuto = answer == 'a';
    offering = true;
#ifdef __ZXNEXT
    if(savedAuto) printf("Hold BREAK to stop\n");
#endif
    do {
        if(!(error = spun_get(id))) continue;
        printf("%s ", id);
        print_error(error);
    } while(missing_next(id));
    getInstalled = false;
    return NULL;
}
