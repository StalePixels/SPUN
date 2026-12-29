#include "../common/spun.h"
#include "gui.h"

// CAPS SHIFT + SPACE, between two installs. The next page must not get the key, so this waits for it to go up
bool break_held(void) {
    if(!in_key_pressed(IN_KEY_SCANCODE_SPACE | 0x8000)) return false;
    in_wait_nokey();
    return true;
}
