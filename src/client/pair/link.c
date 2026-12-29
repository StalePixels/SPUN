#include <arch/zxn.h>
#include <string.h>

#include "../../vendor/NBNtools/clients/common/net.h"
#include "../../vendor/NBNtools/clients/common/util.h"
#include "clock.h"
#include "errors.h"
#include "keys.h"
#include "link.h"
#include "protocol.h"

// The link runs in the ESP's normal mode. In passthrough, which NBNtools uses, the ESP opens a
// dropped connection again and says nothing, so a drop would not show

enum { REPLY_NONE, REPLY_OK, REPLY_ERROR, REPLY_BUSY, REPLY_PROMPT, REPLY_BREAK };

static char at_line[24];
static uint8_t at_used;
static uint16_t payload;
static uint8_t reply;

static char received[REPLY_MAX + 1];
static uint16_t received_used;
static uint16_t line_bytes;
static bool overflow;

static bool connected;
static bool stopped;

static void at_line_end(void) {
    if(at_used && at_line[at_used - 1] == '\r') at_used--;
    at_line[at_used] = 0;
    at_used = 0;
    if(!strcmp(at_line, "OK") || !strcmp(at_line, "SEND OK")) reply = REPLY_OK;
    else if(!strcmp(at_line, "ERROR") || !strcmp(at_line, "FAIL") || !strcmp(at_line, "SEND FAIL")) reply = REPLY_ERROR;
    else if(!strncmp(at_line, "busy", 4)) reply = REPLY_BUSY;
    else if(!strcmp(at_line, "CLOSED")) connected = false;
}

static void payload_start(void) {
    char *at = at_line + 5;

    payload = 0;
    at_line[at_used] = 0;
    for(; *at >= '0' && *at <= '9'; at++) payload = payload * 10 + (*at - '0');
    at_used = 0;
}

static void byte_take(char byte) {
    if(payload) {
        payload--;
        if(received_used == REPLY_MAX) overflow = true;
        else received[received_used++] = byte;
    } else if(byte == '\n') at_line_end();
    else if(byte == ':' && !strncmp(at_line, "+IPD,", 5) && at_used > 5) payload_start();
    else if(byte == '>' && !at_used) reply = REPLY_PROMPT;
    else if((byte != ' ' || at_used) && at_used != sizeof(at_line) - 1) at_line[at_used++] = byte;
}

static void pump(void) {
    while(IO_UART_STATUS & IUS_RX_AVAIL) byte_take(IO_UART_RX);
}

// A BREAK during a wait that cannot end early counts at the next one that can
static bool stop_wanted(void) {
    if(break_down()) stopped = true;
    return stopped;
}

static uint8_t reply_wait(uint8_t seconds, bool breaks) {
    uint32_t deadline = clock_after(seconds);

    while(!reply) {
        pump();
        if(stop_wanted() && breaks) return REPLY_BREAK;
        if(clock_past(deadline)) break;
    }
    return reply;
}

static uint8_t command(char *text) {
    reply = REPLY_NONE;
    NET_Send(text, strlen(text));
    NET_Send("\x0D\x0A", 2);
    return reply_wait(2, false);
}

static void uart_open(void) {
    static const uint32_t clocks[] = { CLK_28_0, CLK_28_1, CLK_28_2, CLK_28_3, CLK_28_4, CLK_28_5, CLK_28_6, CLK_28_7 };
    uint16_t prescaler = clocks[ZXN_READ_REG(REG_VIDEO_TIMING) & 7] / 115200UL;

    IO_UART_BAUD_RATE = prescaler & 0x7F;
    IO_UART_BAUD_RATE = ((prescaler >> 7) & 0x7F) | 0x80;
}

// A program that stopped in passthrough leaves the ESP in it, and +++ with quiet round it ends that
static bool esp_ready(void) {
    if(command("AT") == REPLY_OK) return true;
    wait_frames(4);
    NET_Send("+++", 3);
    wait_frames(60);
    UART_Drain();
    at_used = 0;
    command("");
    return command("AT") == REPLY_OK;
}

const char *link_open(char *server, char *port) {
    uint8_t got;

    stopped = false;
    at_used = payload = 0;
    uart_open();
    UART_Drain();
    if(!esp_ready()) return err_no_wifi;
    command("AT+CIPCLOSE");
    command("AT+CIPMUX=0");
    if(command("AT+CIPMODE=0") != REPLY_OK) return (const char *)err_at_protocol;

    if(stop_wanted()) return err_cancelled;

    received_used = line_bytes = 0;
    overflow = false;
    connected = true;
    reply = REPLY_NONE;
    NET_Connect(server, port);
    got = reply_wait(20, true);
    if(got == REPLY_OK) return NULL;
    if(got == REPLY_BREAK) return err_cancelled;
    connected = false;
    return (const char *)err_failed_connection;
}

const char *link_send(char *text, uint8_t length) {
    char digits[4];
    char *at = digits + 3;
    uint8_t left = length;

    *at = 0;
    do *--at = '0' + left % 10; while(left /= 10);

    reply = REPLY_NONE;
    NET_Send("AT+CIPSEND=", 11);
    NET_Send(at, strlen(at));
    NET_Send("\x0D\x0A", 2);
    while(reply_wait(5, false) == REPLY_OK) reply = REPLY_NONE;
    if(reply != REPLY_PROMPT) return err_lost;

    reply = REPLY_NONE;
    NET_Send(text, length);
    return reply_wait(10, true) == REPLY_BREAK ? err_cancelled : NULL;
}

const char *link_line(char **line, uint32_t deadline) {
    char *end;

    if(line_bytes) {
        received_used -= line_bytes;
        memmove(received, received + line_bytes, received_used);
        line_bytes = 0;
    }
    for(;;) {
        pump();
        end = memchr(received, '\n', received_used);
        if(end) {
            *end = 0;
            line_bytes = end - received + 1;
            *line = received;
            return strlen(received) == line_bytes - 1 ? NULL : err_bad_reply;
        }
        if(overflow) return err_bad_reply;
        if(stop_wanted()) return err_cancelled;
        if(!connected) return err_lost;
        if(clock_past(deadline)) return err_expired;
    }
}

// An ESP that still makes the connection says busy
void link_close(void) {
    uint8_t tries;

    if(!connected) return;
    for(tries = 5; tries && command("AT+CIPCLOSE") == REPLY_BUSY; tries--) wait_frames(30);
    connected = false;
}

// link_close gives up on an ESP that takes long to connect. A program that needs the ESP next waits here for the
// end of that connect, and closes the link if it opened after all
void link_settle(void) {
    uint32_t deadline = clock_after(30);

    while(command("AT") == REPLY_BUSY && !clock_past(deadline)) wait_frames(30);
    command("AT+CIPCLOSE");
}
