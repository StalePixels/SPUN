#include "../common/spun.h"
#include "../gui/gui.h"
#include "ui.h"

// In a run of installs BREAK gives the last button, Cancel, and stops the run
uint8_t modal_run(struct modal *modal) {
    uint8_t choice = ACTION_NONE;

    modal_open(modal);
    while(choice == ACTION_NONE) {
        intrinsic_halt();
        modal->event = input_poll();
        if(offered && modal->event == ' ' && in_key_pressed(IN_KEY_SCANCODE_CAPS)) {
            stopped = true;
            choice = modal->count - 1;
        } else {
            choice = modal_choice(modal);
        }
    }
    modal_close(modal);
    return choice;
}
