#include "../common/spun.h"
#include "net.h"

// After an error in the middle of a reply the rest of it can still come, so the link closes and
// opens again. A download cut short leaves no part of its zip
void net_again(void) {
    if(file_out) esxdos_f_close(file_out);
    file_out = 0;
    if(downloading) esxdos_f_unlink(zipPath);
    downloading = false;
    net_close();
    net_open();
}
