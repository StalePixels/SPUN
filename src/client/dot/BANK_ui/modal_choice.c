#include "../common/spun.h"
#include "../gui/gui.h"
#include "ui.h"

// The button of modal->event, a key or INPUT_CLICK. A dim one does nothing. uint16_t, as a far call returns all of HL
uint16_t modal_choice(struct modal *modal) {
    uint8_t choice = ACTION_NONE;
    uint8_t index;

    if(modal->event == INPUT_CLICK) {
        choice = ula_button_at(modal);
    } else if(modal->event) {
        for(index = 0; index != modal->count; index++) {
            if(tolower(modal->event) == modal->shortcuts[index]) choice = index;
        }
    }
    return choice != ACTION_NONE && modal->inks[choice] != BUTTON_DIM ? choice : ACTION_NONE;
}
