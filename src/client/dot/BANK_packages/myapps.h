#ifndef SPUN_MYAPPS_H
#define SPUN_MYAPPS_H

unsigned char *apps_login(void);
unsigned char *apps_sync(void);
unsigned char *apps_start(void);
void app_add(char *id) __z88dk_fastcall;
unsigned char *app_stops(char *id);
unsigned char *app_stop(char *id);
unsigned char *missing_next(unsigned char *id);
unsigned char *spun_missing(void);

#endif
