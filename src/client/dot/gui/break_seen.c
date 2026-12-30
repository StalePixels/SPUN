#include "../common/spun.h"
#include "gui.h"
#include "../BANK_app/app.h"

bool stopping;
const unsigned char stoppingText[] = "Stopping after this app";

// CAPS SHIFT + SPACE in a run of installs. Between blocks, files and pictures, so the text says at once that the key can go up
bool break_seen(void) {
    if(stopping || !(offered || savedAuto) || !in_key_pressed(IN_KEY_SCANCODE_SPACE | 0x8000)) return stopping;
    stopping = true;
    if(guiOpen) {
        tm_blank(0, HINT_ROW, GUI_COLUMNS, ATTR_TEXT);
        tm_text(1, HINT_ROW, stoppingText, ATTR_KEY);
    } else {
        progress_end();
        printf("%s\n", stoppingText);
    }
    return true;
}
