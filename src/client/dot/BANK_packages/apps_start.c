#include "../common/spun.h"
#include "../gui/gui.h"
#include "catalogue.h"
#include "install.h"
#include "myapps.h"

// What the browser does with the login, at its start and after a pairing. Its offers come after this
unsigned char *apps_start(void) {
    bool any = check_catalogue(NULL);

    apps_login();
    apps_sync();
    updateCount = any ? updates_count() : 0;
    return NULL;
}
