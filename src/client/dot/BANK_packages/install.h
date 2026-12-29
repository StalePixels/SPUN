#ifndef SPUN_INSTALL_H
#define SPUN_INSTALL_H

extern unsigned char *unzipErrors[];
// The app id of this build on its server, from self_update; empty when it is not there
extern unsigned char selfApp[7];
// The app comes from My Apps, not from a name the user typed, so its name shows with -q too
extern bool offering;

unsigned char ask(const char *keys);
void print_error(unsigned char *text) __z88dk_fastcall;
unsigned char install(char *id, bool yes);
unsigned char *dir_make(void);
unsigned char *spun_get(char *id);
unsigned char *spun_update(void);
void self_update(char *name);
unsigned char *install_check(char *id);
void install_start(void);
unsigned char *deps_check(void);
unsigned char *deps_first(void);
unsigned char *dep_install(char *id);
unsigned char *dep_dir(char *id);
unsigned char *gui_install(char *id);
uint16_t updates_count(void);
unsigned char *rows_installed(void);

#endif
