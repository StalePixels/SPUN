#include "../common/spun.h"
#include "../gui/gui.h"
#include "../BANK_packages/myapps.h"
#include "app.h"
#include "cache.h"

#define CACHE   0
#define STOP    1

// Stop is only for an app that .spun updates
static const struct modal_button buttons[] = { { 'a', "Cache", INK_YELLOW }, { 's', "Stop", INK_YELLOW }, { 'c', "Cancel", INK_RED } };
static const struct modal_button cacheButtons[] = { { 'a', "Cache", INK_YELLOW }, { 'c', "Cancel", INK_RED } };

void app_advanced(void) {
    unsigned char *lines[2];
    bool stops = os_call(BANK_PACKAGES, (far_ptr_fn_t)app_stops, appid) != NULL;
    uint8_t choice;

    lines[0] = (unsigned char *)"Cache  Delete the saved pictures of this app.";
    lines[1] = (unsigned char *)"Stop   Never update this app again. Its files stay.";
    if(stops) choice = modal_ask((const unsigned char *)"Advanced", lines, 2, buttons, 3);
    else choice = modal_ask((const unsigned char *)"Advanced", lines, 1, cacheButtons, 2);

    if(choice == CACHE) {
        intrinsic_di();
        pointer_hide();
        cache_clear();
        intrinsic_ei();
    } else if(stops && choice == STOP) {
        app_stop_updates();
    }
}
