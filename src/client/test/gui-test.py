#!/usr/bin/env python3
"""Helpers for the MAME tests of .spun (mame-*.sh).

usage: gui-test.py rows HOST PORT < SCENARIO.in > SCENARIO
       gui-test.py appof HOST PORT COMMAND INDEX
       gui-test.py after SCENARIO RUNDIR
       gui-test.py layer2 SCENARIO RUNDIR HOST PORT DATADIR
       gui-test.py proxy HOST PORT LOG [HOLD FILE]
       gui-test.py drop HOST PORT STAGE LOG

rows   copies the scenario and expands its "@" lines into steps of
       pinesy-harness. The checks compare the tilemap with what .spun should
       draw from the reply that the SPUNServer at HOST:PORT gives now.

       A line for a page starts with the step "ready", so it looks when .spun
       has finished the page and waits for a key, and then checks at once. The
       first page line of a page also checks "SPUN" in the title bar.
       COMMAND is what .spun sends, for example "SPLIST 2", "SPFIND 1 zebra"
       or "SPCAT SLUG PAGE [TEXT]".
         @ROWS COMMAND          the list, rows 3 to 25: the heading, a row for
                                each app as BANK_gui/entry_draw.c and
                                page_show.c draw it, the first one selected,
                                blank rows after the last, and the status line
         @ROWSEL APPID COMMAND  ... with APPID selected
         @INSTALLED ID...       these apps have the checkmark from here on
         @CATS [SEL [PAGE]]     the category picker
         @BUTTONS LETTERS [picker]  the list's button row: the buttons with these
                                shortcut letters are live, the others dim. In
                                the picker the Category button is Back (key b)
         @LOGIN STATE           the right-hand end of the title bar: "live" or
                                "dim" for the Log In button, "in" for the text
                                Logged In, "none" for nothing
         @MOTDBUTTON STATE      the MOTD button beside it: "live" or "dim"
         @APP APPID [SEL [TOP]] the app page: release SEL selected, release TOP
                                at the top of the column
         @APPROW INDEX COMMAND  the app page of entry INDEX of COMMAND's reply
         @CLOG APPID SERIAL     a changelog page
         @MODAL LINES TITLE LABEL:KEY:INK...
                                the whole ULA screen: the box of BANK_ui with
                                LINES lines of text, and nothing else. INK is the
                                Spectrum colour number of the shortcut letter.
                                "_" is a space in TITLE, and INK "dim" a button
                                that does nothing. "after" checks it
         @MOTD SERIAL [TOP]     the message of the day SERIAL, with its line TOP (0,
                                the first, when it is left out) at the top: "last"
                                is the lowest TOP, and "last-N" is N lines above
                                it. All cells of the box, and, by "after", the ULA
       These look at the state that the step before them left, with no "ready":
         @TEXT ROW COL ATTR TEXT  the cells of TEXT, with attribute ATTR
         @BLANK ROW             ROW is empty
         @POINTER X Y           the pointer is there
         @NOULA                 the ULA screen is all 0. "after" checks it
         @LAYER2 NAME WHAT...   a dump of Layer 2 for "layer2"
       These wait or act:
         @WAIT ROW COL ATTR TEXT  until the cells of TEXT are there
         @MOTDEND SERIAL        until the last line of that message is there
         @OPEN APPID COMMAND    moves down to APPID in the list of COMMAND, whose
                                first entry is selected, and presses ENTER
         @PICK SLUG             the same in the category picker
         @BROWSE DIR            picks DIR in NextZXOS's file browser: C:/, C:/APPS or M:
         @GOTO X Y              moves the mouse, in steps, so that the pointer
                                goes from where the last @GOTO or @POINTER left
                                it (160,128 at first) to X,Y in pixels, and waits
                                until it is there ($BFD8, gui/isr.asm)
         @GOTOCAT SLUG          ... to the picker row of SLUG ("all" for All)
         @SHOWN, @HIDDEN        a snapshot, in which "after" looks for pixels of
                                a colour that only the pointer has

appof  prints the app id of entry INDEX of COMMAND's reply.

after  checks the @SHOWN, @HIDDEN, @MODAL and @NOULA lines of the expanded
       SCENARIO against its run folder RUNDIR. An @MODAL dump must hold exactly
       the box that BANK_ui draws, drawn with the font from the same dump. It
       prints a line for each and exits with 1 if one is wrong or missing.

layer2 checks each "@LAYER2" dump of the expanded SCENARIO in RUNDIR. A page
       dump must hold each thumbnail file of DATADIR/<user>/thumb/<app>/<slot>
       in its place (BANK_app/thumb_rect.c) for the slots that SPINFO lists,
       the placeholder (BANK_screen/placeholder_draw.c) in the others, 0
       everywhere else, the default palette, and 320x256 mode. A full dump
       must hold the pixels and palette of DATADIR/<user>/nxi/<app>/<slot>, in
       the mode of its size. A splash dump, after the splash, must hold the
       splash's last picture (BANK_screen/splash.c), with Layer 2 off and the
       tilemap on. It prints a line for each and exits with 1 if one is wrong
       or missing.

proxy  takes a free port of 127.0.0.1, prints "listening on 127.0.0.1:PORT",
       and passes each connection on to the server at HOST:PORT. It writes each
       command line that the client sends to LOG, and each error reply of the
       server, such as NoApp_ERROR, after "< ". With HOLD, the first command
       that starts with HOLD gets half of its reply, and the rest when FILE is
       there: a scenario makes it with "touch" after it has looked at the
       machine during the read.

drop   the same, but closes the first connection at STAGE:
       connect  as soon as it is made, before the client sends anything;
       request  when the client's first command line arrives, which is not
                passed on, so no reply comes;
       midblock in the middle of the first block of a file: after the client
                acknowledges the file header, 1000 bytes of the block pass;
       between  between blocks: when the client acknowledges the first whole
                block, which is not passed on.
       Later connections, such as the ESP8266's own reconnect in passthrough
       mode, pass untouched. It writes "dropped STAGE" to LOG.
"""
import os
import re
import socket
import sys
import threading
import time

COLUMNS = 80
ATTR_TEXT = 0x00
ATTR_KEY = 0x02
ATTR_BAR = 0x04
ATTR_BAR_KEY = 0x06
ATTR_BLACK = 0x08

HEAD_ROW = 3
LIST_ROW = 4
LIST_ROWS = 20
STATUS_ROW = 25
COL_ID, COL_TITLE, COL_USER, COL_VERSION, COL_DATE, COL_INSTALLED = 1, 8, 39, 56, 65, 77
TITLE_WIDTH, VERSION_WIDTH = 30, 8
HEADING = 'App    Title                          Publisher        Version  Released   Inst'
# The checkmark glyph, in the font's CP437 place (BANK_screen/specp437_128-255.bin)
INSTALLED_MARK = '\xFB'

TAG_TOTAL, TAG_PAGE, TAG_PAGES, TAG_APP = 0x01, 0x02, 0x03, 0x10
TAG_APP_ID, TAG_USERNAME, TAG_TITLE, TAG_VERSION, TAG_DOWNLOADS = 0x11, 0x12, 0x13, 0x15, 0x16
TAG_SERIAL, TAG_DATE, TAG_RELEASE, TAG_CATEGORY = 0x14, 0x17, 0x18, 0x19
TAG_SCREENSHOT, TAG_SLOT, TAG_WIDTH = 0x1A, 0x1B, 0x1C
TAG_CATEGORY_ENTRY, TAG_SLUG = 0x20, 0x21
TAG_PREVIOUS, TAG_NEXT = 0x28, 0x29
TAG_DESCRIPTION, TAG_CHANGELOG, TAG_MOTD = 0x80, 0x81, 0x83
LONG_TAG = 0x80

TITLE_ROW, BUTTON_ROW = 1, 30

# The app page (BANK_app/app.h) and its thumbnail sizes (src/web/src/lib/thumbs.ts)
SLOTS = 5
THUMB_BIG = (128, 96)
THUMB_SMALL = (64, 48)
THUMB_X, THUMB_Y, THUMB_GAP = 4, 16, 4
THUMB_PER_COLUMN = THUMB_BIG[1] // THUMB_SMALL[1]
THUMB_COLUMNS = (SLOTS - 2) // THUMB_PER_COLUMN + 1
THUMB_RIGHT = THUMB_X + THUMB_BIG[0] + THUMB_COLUMNS * (THUMB_GAP + THUMB_SMALL[0])
INFO_COL = THUMB_RIGHT // 4 + 1
TEXT_ROW = (THUMB_Y + THUMB_BIG[1]) // 8 + 1
TEXT_END = STATUS_ROW - 1
REL_COL = 52
COL_REL_DATE = REL_COL + 17
REL_BAR_COL = REL_COL - 1
REL_BAR_WIDTH = COLUMNS - REL_BAR_COL
LEFT_WIDTH = REL_BAR_COL - 2
REL_HEAD_ROW = TEXT_ROW
REL_ROW = REL_HEAD_ROW + 1
REL_ROWS = TEXT_END - REL_ROW
REL_SCROLL_COL = COLUMNS - 1
# The arrows are tiles 30 and 31 (BANK_screen/font_load.asm); the track and thumb glyphs are in the font's CP437 places
REL_SCROLL_UP, REL_SCROLL_DOWN = '\x1E', '\x1F'
REL_SCROLL_TRACK, REL_SCROLL_THUMB = '\xB0', '\xDB'
HINT_ROW = 27
HINT = 'Up/Down: release   ENTER or click: changelog   1-5 or click: picture'
CLOG_ROW = 5
CLOG_ROWS = BUTTON_ROW - 1 - CLOG_ROW
TEXT_WIDTH = COLUMNS - 2
APP_BUTTONS = [(1, 'b', 'Back'), (8, 'c', 'Changelog'), (31, 'q', 'Quit'), (20, 'i', 'Install'), (38, 'a', 'Advanced'), (49, 'u', 'Queue')]


def read_exact(sock, n):
    data = b''
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:
            raise SystemExit(f'server closed the connection after {len(data)} of {n} bytes')
        data += chunk
    return data


def fields(block):
    at = 0
    while at < len(block):
        tag = block[at]
        length = block[at + 1]
        at += 2
        if tag >= LONG_TAG:
            length |= block[at] << 8
            at += 1
        yield tag, block[at:at + length]
        at += length


def number(value):
    return int.from_bytes(value, 'little')


def reply_block(host, port, command):
    with socket.create_connection((host, port), timeout=10) as sock:
        sock.sendall(command.encode() + b'\n')
        head = read_exact(sock, 1)
        if head[0] != 2:
            raise SystemExit(f'{command}: server said {head + sock.recv(100)!r}')
        version, = read_exact(sock, 1)
        if version != 1:
            raise SystemExit(f'{command}: SPUN format version {version}')
        size = number(read_exact(sock, 2))
        block = read_exact(sock, size)
        checksum, = read_exact(sock, 1)
        if checksum != sum(block) & 0xFF:
            raise SystemExit(f'{command}: bad checksum')
    return block


def text(value):
    return value.decode('latin-1')


def request(host, port, command):
    block = reply_block(host, port, command)
    reply = {'total': 0, 'page': 0, 'pages': 0, 'apps': []}
    for tag, value in fields(block):
        if tag == TAG_TOTAL:
            reply['total'] = number(value)
        elif tag == TAG_PAGE:
            reply['page'] = number(value)
        elif tag == TAG_PAGES:
            reply['pages'] = number(value)
        elif tag == TAG_APP:
            app = {'id': '', 'username': '', 'title': '', 'version': '', 'downloads': 0, 'date': ''}
            for inner, data in fields(value):
                if inner == TAG_APP_ID:
                    app['id'] = data.decode('latin-1')
                elif inner == TAG_USERNAME:
                    app['username'] = data.decode('latin-1')
                elif inner == TAG_TITLE:
                    app['title'] = data.decode('latin-1')
                elif inner == TAG_VERSION:
                    app['version'] = data.decode('latin-1')
                elif inner == TAG_DOWNLOADS:
                    app['downloads'] = number(data)
                elif inner == TAG_DATE:
                    app['date'] = data.decode('latin-1')
            reply['apps'].append(app)
    return reply


def info(host, port, appid):
    """The SPINFO page 1 of appid, as BANK_net/gui_info.c reads it."""
    app = {'id': appid, 'username': '', 'title': '', 'description': '', 'downloads': 0, 'total': 0,
           'categories': [], 'shots': {}, 'releases': []}
    for tag, value in fields(reply_block(host, port, f'SPINFO {appid} 1')):
        if tag == TAG_TOTAL:
            app['total'] = number(value)
        elif tag == TAG_USERNAME:
            app['username'] = text(value)
        elif tag == TAG_TITLE:
            app['title'] = text(value)
        elif tag == TAG_DESCRIPTION:
            app['description'] = text(value)
        elif tag == TAG_DOWNLOADS:
            app['downloads'] = number(value)
        elif tag == TAG_CATEGORY:
            app['categories'].append(text(value))
        elif tag == TAG_SCREENSHOT:
            inner = dict(fields(value))
            app['shots'][number(inner[TAG_SLOT])] = number(inner[TAG_WIDTH])
        elif tag == TAG_RELEASE:
            inner = dict(fields(value))
            app['releases'].append((number(inner[TAG_SERIAL]), text(inner[TAG_VERSION]), text(inner[TAG_DATE])))
    return app


def changelog(host, port, appid, serial):
    reply = {'version': '', 'date': '', 'changelog': ''}
    for tag, value in fields(reply_block(host, port, f'SPCLOG {appid} {serial}')):
        if tag == TAG_VERSION:
            reply['version'] = text(value)
        elif tag == TAG_DATE:
            reply['date'] = text(value)
        elif tag == TAG_CHANGELOG:
            reply['changelog'] = text(value)
    return reply


def wrap(value, width, rows):
    """BANK_app/text_wrap.c: the lines it draws."""
    lines = []
    while value and len(lines) != rows:
        length = 0
        while length < len(value) and value[length] != '\n' and length != width:
            length += 1
        cut = length
        if length == width and length < len(value) and value[length] not in ' \n':
            while cut and value[cut] != ' ':
                cut -= 1
            if not cut:
                cut = length
        lines.append(value[:cut])
        value = value[cut:]
        if value[:1] in (' ', '\n') and value:
            value = value[1:]
    return lines


class Screen:
    """Tilemap rows as (character, attribute) cells."""

    def __init__(self):
        self.rows = {row: [(0x20, ATTR_TEXT)] * COLUMNS for row in range(TITLE_ROW + 1, BUTTON_ROW + 1)}

    def text(self, col, row, value, attr=ATTR_TEXT):
        for i, ch in enumerate(value):
            self.rows[row][col + i] = (ord(ch), attr)

    def attr(self, col, row, count, attr):
        for i in range(col, col + count):
            self.rows[row][i] = (self.rows[row][i][0], attr)

    def buttons(self, buttons):
        for col, key, label in buttons:
            self.text(col, BUTTON_ROW, ' ' + label + ' ', ATTR_BAR)
            at = label.lower().index(key)
            self.attr(col + 1 + at, BUTTON_ROW, 1, ATTR_BAR_KEY)

    def lines(self):
        return settled() + [cells_line(row, cells) for row, cells in sorted(self.rows.items())]


def thumb_rect(slot):
    """BANK_app/thumb_rect.c: x, y, width, height in 320x256 Layer 2."""
    if slot == 1:
        return THUMB_X, THUMB_Y, *THUMB_BIG
    small = slot - 2
    x = THUMB_X + THUMB_BIG[0] + THUMB_GAP + (small // THUMB_PER_COLUMN) * (THUMB_SMALL[0] + THUMB_GAP)
    y = THUMB_Y + (small % THUMB_PER_COLUMN) * THUMB_SMALL[1]
    return x, y, *THUMB_SMALL


def app_page(host, port, appid, sel, top=None):
    app = info(host, port, appid)
    screen = Screen()
    for slot in range(1, SLOTS + 1):
        x, y, w, h = thumb_rect(slot)
        for row in range(h // 8):
            screen.attr(x // 4, y // 8 + row, w // 4, ATTR_BLACK)
    row = THUMB_Y // 8
    screen.text(INFO_COL, row, 'Downloads', ATTR_KEY)
    screen.text(INFO_COL, row + 1, str(app['downloads']))
    screen.text(INFO_COL, row + 3, 'App id', ATTR_KEY)
    screen.text(INFO_COL, row + 4, appid)
    screen.text(INFO_COL, row + 6, 'Releases', ATTR_KEY)
    screen.text(INFO_COL, row + 7, str(app['total']))
    row = TEXT_ROW
    screen.text(1, row, app['title'], ATTR_KEY)
    screen.text(1, row + 1, f'by {app["username"]}')
    row += 2
    categories = ', '.join(app['categories']) or 'none'
    for line in wrap(f'Categories: {categories}', LEFT_WIDTH, 2):
        screen.text(1, row, line)
        row += 1
    for n, line in enumerate(wrap(app['description'], LEFT_WIDTH, TEXT_END - row)):
        screen.text(1, row + n, line)
    screen.text(REL_COL, REL_HEAD_ROW, 'Version', ATTR_KEY)
    screen.text(COL_REL_DATE, REL_HEAD_ROW, 'Date', ATTR_KEY)
    if top is None:
        top = sel - REL_ROWS + 1 if sel >= REL_ROWS else 0
    for n, (_, version, date) in enumerate(app['releases'][top:top + REL_ROWS]):
        screen.text(REL_COL, REL_ROW + n, version)
        screen.text(COL_REL_DATE, REL_ROW + n, date)
    # BANK_app/releases_draw.c and releases_thumb.c: the scrollbar, only when the
    # releases do not fit, and then the selection bar stops before it
    scrolls = len(app['releases']) > REL_ROWS
    if scrolls:
        last = len(app['releases']) - REL_ROWS
        thumb = REL_ROW + 1 + (top * (REL_ROWS - 3) + last // 2) // last
        for row in range(REL_ROW, REL_ROW + REL_ROWS):
            if row == REL_ROW:
                glyph = REL_SCROLL_UP
            elif row == REL_ROW + REL_ROWS - 1:
                glyph = REL_SCROLL_DOWN
            else:
                glyph = REL_SCROLL_THUMB if row == thumb else REL_SCROLL_TRACK
            screen.text(REL_SCROLL_COL, row, glyph)
    if app['releases']:
        screen.attr(REL_BAR_COL, REL_ROW + sel - top, REL_BAR_WIDTH - scrolls, ATTR_BAR)
    screen.text(1, HINT_ROW, HINT)
    screen.buttons(APP_BUTTONS)
    head = (f'# app page of {appid}: screenshots {sorted(app["shots"].items())}, {len(app["releases"])} releases, '
            f'release {sel} selected, release {top} at the top')
    return [head] + screen.lines()


def clog_page(host, port, appid, serial):
    app = info(host, port, appid)
    reply = changelog(host, port, appid, serial)
    screen = Screen()
    screen.text(1, TITLE_ROW + 2, f'Changelog of {app["title"]} {reply["version"]}, {reply["date"]}', ATTR_KEY)
    if reply['changelog']:
        for n, line in enumerate(wrap(reply['changelog'], TEXT_WIDTH, CLOG_ROWS)):
            screen.text(1, CLOG_ROW + n, line)
    else:
        screen.text(1, CLOG_ROW, 'This release has no changelog.')
    screen.buttons(APP_BUTTONS[:1])
    return [f'# changelog of {appid} serial {serial}'] + screen.lines()


LIST_BUTTONS = [(1, 'p', 'Prev'), (8, 'n', 'Next'), (15, 's', 'Search'), (24, 'c', 'Category'), (35, 'h', 'Help'), (42, 'q', 'Quit'), (49, 'u', 'Queue')]
ATTR_BAR_DIM = 0x0C


def list_buttons(live, picker=False):
    """The button row of the list (BANK_gui/buttons.c, buttons_show.c): the
    shortcut letters in LIVE are live, the other buttons are dim, with no
    highlighted letter."""
    screen = Screen()
    buttons = [(24, 'b', 'Back') if picker and key == 'c' else (col, key, label) for col, key, label in LIST_BUTTONS]
    for col, key, label in buttons:
        screen.text(col, BUTTON_ROW, ' ' + label + ' ', ATTR_BAR if key in live else ATTR_BAR_DIM)
        if key in live:
            screen.attr(col + 1 + label.lower().index(key), BUTTON_ROW, 1, ATTR_BAR_KEY)
    return settled() + [cells_line(BUTTON_ROW, screen.rows[BUTTON_ROW][:56])]


def login_cells(state):
    """The right-hand end of the title bar (gui/title_draw.c), from column 70."""
    cells = [(0x20, ATTR_BAR)] * 10
    if state == 'in':
        cells = [(ord(c), ATTR_BAR) for c in 'Logged In ']
    elif state in ('live', 'dim'):
        cells[2:] = [(ord(c), ATTR_BAR if state == 'live' else ATTR_BAR_DIM) for c in ' Log In ']
        if state == 'live':
            cells[3] = (ord('L'), ATTR_BAR_KEY)
    elif state != 'none':
        raise SystemExit(f'@LOGIN {state}?')
    return cells


def motd_button(state):
    """The MOTD button, columns 64 to 69 of the title bar (gui/title_draw.c)."""
    if state not in ('live', 'dim'):
        raise SystemExit(f'@MOTDBUTTON {state}?')
    cells = [(ord(c), ATTR_BAR if state == 'live' else ATTR_BAR_DIM) for c in ' MOTD ']
    if state == 'live':
        cells[1] = (ord('M'), ATTR_BAR_KEY)
    return cells


# The box of the message (BANK_motd): tilemap columns 10 to 69 and rows 4 to 26, with the text from row 6, column 12.
# Attribute 0x0B is black on white under the ULA, 0x0A the same over it
MOTD_ROWS, MOTD_WIDTH = 18, 56
MOTD_BOX_COL, MOTD_BOX_ROW = 10, 4
ATTR_MODAL, ATTR_MODAL_UNDER = 0x0A, 0x0B


def motd(host, port, serial):
    """SPMOTD SERIAL: its date, whether it has a previous and a next one, and its lines."""
    reply = {tag: value for tag, value in fields(reply_block(host, port, f'SPMOTD {serial}'))}
    if number(reply[TAG_SERIAL]) != int(serial):
        raise SystemExit(f'SPMOTD {serial}: serial {number(reply[TAG_SERIAL])}')
    return text(reply[TAG_DATE]), TAG_PREVIOUS in reply, TAG_NEXT in reply, wrap(text(reply[TAG_MOTD]), MOTD_WIDTH, 1 << 16)


def motd_box(host, port, serial, where, name):
    date, before, after_it, lines = motd(host, port, serial)
    last = max(0, len(lines) - MOTD_ROWS)
    top = last - int(where[5:] or 0) if where.startswith('last') else int(where)
    out = [f'# message {serial}, {len(lines)} lines, line {top} at the top'] + settled()
    for row in range(MOTD_ROWS + 5):
        cells = [(0x20, ATTR_MODAL_UNDER)] * 60
        at = row - 2
        if 0 <= at < MOTD_ROWS:
            for i, ch in enumerate(lines[top + at] if top + at < len(lines) else ''):
                cells[2 + i] = (ord(ch), ATTR_MODAL_UNDER)
            if last:
                thumb = 1 + (top * (MOTD_ROWS - 3) + last // 2) // last
                glyph = (REL_SCROLL_UP if at == 0 else REL_SCROLL_DOWN if at == MOTD_ROWS - 1
                         else REL_SCROLL_THUMB if at == thumb else REL_SCROLL_TRACK)
                cells[58] = (ord(glyph), ATTR_MODAL)
        out.append(cells_line(MOTD_BOX_ROW + row, cells, MOTD_BOX_COL))
    return out + [f'dump 5:0 8192 {name}', f'#ula {name} {MOTD_ROWS} MOTD_{date} Prev:p:{5 if before else "dim"} '
                  f'Next:n:{5 if after_it else "dim"} Close:c:2']


def row_cells(texts, attr=ATTR_TEXT):
    cells = [(0x20, ATTR_TEXT)] * COLUMNS
    for col, text in texts:
        for i, ch in enumerate(text):
            cells[col + i] = (ord(ch), attr)
    return cells


def cells_line(row, cells, col=0, word='check'):
    hexes = ' '.join(f'{c:02x} {a:02x}' for c, a in cells)
    return f'{word} tiles {row} {col} {hexes}'


def text_line(row, col, attr, value, word='check'):
    return [f'# {value}', cells_line(row, [(ord(c), attr) for c in value], col, word)]


def settled():
    """.spun has finished what it does and waits for a key, and its title bar is there."""
    return ['ready', cells_line(TITLE_ROW, [(ord(c), ATTR_BAR) for c in 'SPUN'], 1)]


def categories(host, port, page=1):
    """SPCATS page: (total, page, pages, [(slug, name)])."""
    block = reply_block(host, port, f'SPCATS {page}')
    counts = {'total': 0, 'page': 0, 'pages': 0}
    listed = []
    for tag, value in fields(block):
        if tag == TAG_TOTAL:
            counts['total'] = number(value)
        elif tag == TAG_PAGE:
            counts['page'] = number(value)
        elif tag == TAG_PAGES:
            counts['pages'] = number(value)
        elif tag == TAG_CATEGORY_ENTRY:
            inner = dict(fields(value))
            listed.append((text(inner[TAG_SLUG]), text(inner[TAG_CATEGORY])))
    return counts['total'], counts['page'], counts['pages'], listed


def category_name(host, port, slug):
    page = 1
    while True:
        _, _, pages, listed = categories(host, port, page)
        for found, name in listed:
            if found == slug:
                return name
        if page >= pages:
            raise SystemExit(f'no category {slug}')
        page += 1


def status(command, reply, name=None):
    words = command.split(' ', 2)
    if words[0] == 'SPCAT':
        rest = command.split(' ', 3)
        if len(rest) > 3:
            if not reply['total']:
                return f'Search "{rest[3]}" in {name}: 0 found'
            return f'Search "{rest[3]}" in {name}: {reply["total"]} found, page {reply["page"]} of {reply["pages"]}'
        return f'{name}: {reply["total"]} apps, page {reply["page"]} of {reply["pages"]}'
    if words[0] == 'SPFIND':
        if not reply['total']:
            return f'Search "{words[2]}": 0 found'
        return f'Search "{words[2]}": {reply["total"]} found, page {reply["page"]} of {reply["pages"]}'
    return f'Catalogue: {reply["total"]} apps, page {reply["page"]} of {reply["pages"]}'


def rows(command, host, port, sel=0, installed=()):
    reply = request(host, port, command)
    name = category_name(host, port, command.split(' ')[1]) if command.startswith('SPCAT ') else None
    lines = [f'# {command}: {reply["total"]} in all, page {reply["page"]} of {reply["pages"]}, '
             f'{len(reply["apps"])} here: ' + ' '.join(app['id'] for app in reply['apps'])] + settled()
    lines.append(cells_line(HEAD_ROW, row_cells([(1, HEADING)], ATTR_KEY)))
    for n in range(LIST_ROWS):
        if n < len(reply['apps']):
            app = reply['apps'][n]
            cells = row_cells([
                (COL_ID, app['id']),
                (COL_TITLE, app['title'][:TITLE_WIDTH]),
                (COL_USER, app['username']),
                (COL_VERSION, app['version'][:VERSION_WIDTH]),
                (COL_DATE, app['date']),
                (COL_INSTALLED, INSTALLED_MARK if app['id'] in installed else ''),
            ])
        else:
            cells = row_cells([])
        if n == sel and n < len(reply['apps']):
            cells = [(c, ATTR_BAR) for c, _ in cells]
        lines.append(cells_line(LIST_ROW + n, cells))
    lines.append(cells_line(STATUS_ROW, row_cells([(1, status(command, reply, name))])))
    return lines


def category_rows(host, port, sel=0, page=1):
    """The category picker (BANK_gui/page_show.c): All, then one name per row."""
    total, got, pages, listed = categories(host, port, page)
    lines = [f'# SPCATS {page}: {total} in all, page {got} of {pages}, here: ' + ' '.join(slug for slug, _ in listed)] + settled()
    lines.append(cells_line(HEAD_ROW, row_cells([(1, 'Category')], ATTR_KEY)))
    names = ['All'] + [name for _, name in listed]
    for n in range(LIST_ROWS + 1):
        cells = row_cells([(1, names[n])] if n < len(names) else [])
        if n == sel and n < len(names):
            cells = [(c, ATTR_BAR) for c, _ in cells]
        lines.append(cells_line(LIST_ROW + n, cells))
    lines.append(cells_line(STATUS_ROW, row_cells([(1, f'Categories: {total}, page {got} of {pages}')])))
    return lines


POINTER = 0xBFD8

# Where the pointer is, and what the mouse reads. The program moves the pointer
# by the change of each reading as a signed byte, and Y is upside down: a rise of
# the reading moves the pointer up. A scenario starts at 160,128 with the mouse
# reading 128,128, so it has the step "mouse move 128 128" before .spun starts.
mouse = {'rx': 128, 'ry': 128, 'px': 160, 'py': 128}
MOUSE_STEP = 120
CATEGORY_X, CATEGORY_ROW = 40, LIST_ROW + 1


def pointer_line(word, x, y):
    return f'{word} mem {POINTER:#06x} {x & 0xFF:02x} {x >> 8:02x} {y & 0xFF:02x} {y >> 8:02x}'


def goto(x, y):
    """The steps that take the pointer to x,y. Each move waits until .spun has
    read the one before it, as two at once would be one change of more than 127."""
    lines = []
    while (mouse['px'], mouse['py']) != (x, y):
        dx = max(-MOUSE_STEP, min(MOUSE_STEP, x - mouse['px']))
        dy = max(-MOUSE_STEP, min(MOUSE_STEP, y - mouse['py']))
        mouse['rx'] = (mouse['rx'] + dx) % 256
        mouse['ry'] = (mouse['ry'] - dy) % 256
        mouse['px'] += dx
        mouse['py'] += dy
        lines += [f'mouse move {mouse["rx"]} {mouse["ry"]}', 'wait mouse']
    return lines + [pointer_line('wait', x, y)]


def browse(where):
    """The steps in NextZXOS's file browser, which starts in C:/. It takes keys
    when the bar is there: attribute 30 on a file, 28 on a directory. The first
    entry is .gitignore, the second APPS; in APPS the first is "."."""
    out = ['# the browser: ' + where, 'wait screenat 21 0 Browser', 'wait mem 5:0x1840 30 30 30']
    if where == 'C:/APPS':
        out += ['ostype 6', 'wait mem 5:0x1860 28 28 28', 'ostype {ENTER}', 'wait mem 5:0x1840 28 28 28']
    elif where == 'M:':
        # The path at the top is 0M:/, the row of APPS is empty, and the bar is back
        out += ['ostype d', 'wait mem 5:0x0200 27', 'wait mem 5:0x0360 00 00', 'wait mem 5:0x1840 30 30 30']
    elif where != 'C:/':
        raise SystemExit(f'@BROWSE {where}?')
    return out + ['ostype {SPACE}']


def index_of(appid, command, host, port):
    return [app['id'] for app in request(host, port, command)['apps']].index(appid)


def down_to(at):
    return (['type ' + '{DOWN}' * at] if at else []) + ['type {ENTER}']


def expand(host, port):
    installed = ()
    dumps = 0
    for raw in sys.stdin:
        line = raw.rstrip('\n')
        word, _, rest = line.partition(' ')
        args = rest.split()
        if not word.startswith('@'):
            # A scenario can move the mouse itself, from a pointer that it knows
            if line.startswith('mouse move '):
                mouse['rx'], mouse['ry'] = int(args[1]), int(args[2])
            out = [line]
        elif word == '@INSTALLED':
            installed = args
            out = [f'# installed: {rest}']
        elif word == '@ROWS':
            out = rows(rest, host, port, installed=installed)
        elif word == '@ROWSEL':
            appid, command = rest.split(' ', 1)
            out = rows(command, host, port, index_of(appid, command, host, port), installed)
        elif word == '@CATS':
            out = category_rows(host, port, *map(int, args))
        elif word == '@BUTTONS':
            out = [f'# buttons live: {rest}'] + list_buttons(args[0], 'picker' in args)
        elif word == '@LOGIN':
            out = [f'# title bar: {rest}'] + settled() + [cells_line(TITLE_ROW, login_cells(rest), 70)]
        elif word == '@MOTDBUTTON':
            out = [f'# title bar: MOTD {rest}'] + settled() + [cells_line(TITLE_ROW, motd_button(rest), 64)]
        elif word == '@MOTD':
            dumps += 1
            out = motd_box(host, port, args[0], args[1] if len(args) > 1 else '0', f'motd-{dumps}')
        elif word == '@MOTDEND':
            line = motd(host, port, rest)[3][-1]
            out = text_line(MOTD_BOX_ROW + 2 + MOTD_ROWS - 1, MOTD_BOX_COL + 2, ATTR_MODAL_UNDER, line, 'wait')
        elif word == '@GOTO':
            out = [f'# pointer to {rest}'] + goto(int(args[0]), int(args[1]))
        elif word == '@GOTOCAT':
            _, _, _, listed = categories(host, port)
            at = 0 if rest == 'all' else [found for found, _ in listed].index(rest) + 1
            out = [f'# pointer to the picker row of {rest}'] + goto(CATEGORY_X, (CATEGORY_ROW + at - 1) * 8 + 4)
        elif word == '@APPROW':
            index, command = rest.split(' ', 1)
            appid = request(host, port, command)['apps'][int(index)]['id']
            out = app_page(host, port, appid, 0)
        elif word == '@PICK':
            _, _, _, listed = categories(host, port)
            out = [f'# pick {rest}'] + down_to([found for found, _ in listed].index(rest) + 1)
        elif word == '@OPEN':
            appid, command = rest.split(' ', 1)
            out = [f'# open {appid}'] + down_to(index_of(appid, command, host, port))
        elif word == '@APP':
            sel = [int(n) for n in args[1:]]
            out = app_page(host, port, args[0], sel[0] if sel else 0, sel[1] if len(sel) > 1 else None)
        elif word == '@CLOG':
            out = clog_page(host, port, *args)
        elif word == '@LAYER2':
            out = [f'layer2 {args[0]}', f'#layer2 {rest}']
        elif word == '@BROWSE':
            out = browse(rest)
        elif word == '@POINTER':
            mouse['px'], mouse['py'] = int(args[0]), int(args[1])
            out = [f'# pointer at {rest}', pointer_line('check', mouse['px'], mouse['py'])]
        elif word in ('@TEXT', '@WAIT'):
            row, col, attr, value = rest.split(' ', 3)
            out = text_line(int(row), int(col), int(attr, 0), value, 'wait' if word == '@WAIT' else 'check')
        elif word == '@BLANK':
            out = [f'# row {rest} is empty', cells_line(int(rest), Screen().rows[int(rest)])]
        elif word in ('@MODAL', '@NOULA'):
            dumps += 1
            name = f'{word[1:].lower()}-{dumps}'
            out = (settled() if word == '@MODAL' else []) + [f'dump 5:0 8192 {name}', f'#ula {name} {rest}']
        elif word in ('@SHOWN', '@HIDDEN'):
            dumps += 1
            name = f'{word[1:].lower()}-{dumps}'
            out = [f'snap {name}', f'#pointer {name}']
        else:
            raise SystemExit(f'{line}?')
        print('\n'.join(out))


# The colours of the tilemap (BANK_screen/screen_on.c) in MAME's snapshots: the
# FoaK blue, white, yellow, red and the two greys of a dim button, and the black
# of the fallback colour in the border around it. The pointer has others.
# The GUI's colours and the splash's green and cyan; the pointer has none of them
GUI_COLOURS = {(0, 0, 182), (255, 255, 255), (255, 255, 0), (255, 0, 0), (73, 73, 109), (146, 146, 182),
               (0, 0, 0), (0, 255, 0), (0, 255, 255)}


def pointers(scenario, rundir):
    from PIL import Image
    lines = []
    for name in re.findall(r'^#pointer (\S+)$', scenario, re.MULTILINE):
        path = os.path.join(rundir, 'snap', f'snap-{name}.png')
        if not os.path.exists(path):
            lines.append(f'pointer   {name} MISSING')
            continue
        count = sum(1 for pixel in Image.open(path).convert('RGB').getdata() if pixel not in GUI_COLOURS)
        verdict = 'MATCH' if (count > 0) == name.startswith('shown') else 'DIFFERENT'
        lines.append(f'pointer   {name}: {count} pointer pixels {verdict}')
    return lines


# Letters of the Sinclair ROM font, and the default Layer 2 palette's red,
# yellow, green and cyan
ROM_GLYPHS = {
    'A': (0x00, 0x3C, 0x42, 0x42, 0x7E, 0x42, 0x42, 0x00),
    'D': (0x00, 0x78, 0x44, 0x42, 0x42, 0x44, 0x78, 0x00),
    'E': (0x00, 0x7E, 0x40, 0x7C, 0x40, 0x40, 0x7E, 0x00),
    'I': (0x00, 0x3E, 0x08, 0x08, 0x08, 0x08, 0x3E, 0x00),
    'L': (0x00, 0x40, 0x40, 0x40, 0x40, 0x40, 0x7E, 0x00),
    'N': (0x00, 0x42, 0x62, 0x52, 0x4A, 0x46, 0x42, 0x00),
    'P': (0x00, 0x7C, 0x42, 0x42, 0x7C, 0x40, 0x40, 0x00),
    'S': (0x00, 0x3C, 0x40, 0x3C, 0x02, 0x42, 0x3C, 0x00),
    'T': (0x00, 0xFE, 0x10, 0x10, 0x10, 0x10, 0x10, 0x00),
    'U': (0x00, 0x42, 0x42, 0x42, 0x42, 0x42, 0x3C, 0x00),
    'X': (0x00, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x00),
}
PLACEHOLDER_GLYPHS = ROM_GLYPHS
PLACEHOLDER_COLOURS = {'S': 0xE0, 'P': 0xFC, 'U': 0x1C, 'N': 0x1F}
RAINBOW = (0xE0, 0xFC, 0x1C, 0x1F)
SPLASH_TOP = 96
SPLASH_WORDS = ('STALE', 'PIXELS', 'UPDATES', 'NEXTS')


def splash():
    """BANK_screen/splash.c at its end: in each 64 px column of 320x256 Layer
    2, rows 96-159 hold S, P, U and N at 8 times the ROM font, then the four
    words at the font's width and twice its height, each centred, in the
    rainbow colours; everything else is black. Offsets x * 256 + y."""
    out = bytearray(320 * 256)
    def put(x, y, value):
        out[x * 256 + SPLASH_TOP + y] = value
    for column, letter in enumerate('SPUN'):
        for line, bits in enumerate(ROM_GLYPHS[letter]):
            for bit in range(8):
                if bits & (0x80 >> bit):
                    for dx in range(8):
                        for dy in range(8):
                            put(column * 64 + bit * 8 + dx, line * 8 + dy, RAINBOW[column])
    for n, word in enumerate(SPLASH_WORDS):
        left = 256 + (64 - len(word) * 8) // 2
        for i, letter in enumerate(word):
            for line, bits in enumerate(ROM_GLYPHS[letter]):
                for bit in range(8):
                    if bits & (0x80 >> bit):
                        for dy in range(2):
                            put(left + i * 8 + bit, n * 16 + line * 2 + dy, RAINBOW[n])
    return bytes(out)


def placeholder(w, h):
    """BANK_screen/placeholder_draw.c: S P over U N at the largest whole scale
    that leaves room around the letters, the margins half the gap between the
    letters, across and down, on black."""
    scale = (h - 1) // 16
    cell = scale * 8
    across = (w - 2 * cell) // 4
    down = (h - 2 * cell) // 4
    out = {(x, y): 0 for x in range(w) for y in range(h)}
    for n, letter in enumerate('SPUN'):
        left = across + (n % 2) * (2 * across + cell)
        top = down + (n // 2) * (2 * down + cell)
        for line, bits in enumerate(PLACEHOLDER_GLYPHS[letter]):
            for bit in range(8):
                if bits & (0x80 >> bit):
                    for dx in range(scale):
                        for dy in range(scale):
                            out[left + bit * scale + dx, top + line * scale + dy] = PLACEHOLDER_COLOURS[letter]
    return out


DEFAULT_PALETTE = bytes(b for i in range(256) for b in (i, (i | i >> 1) & 1))


def nxi_palette(data):
    return bytes(b if n % 2 == 0 else b & 1 for n, b in enumerate(data[:512]))


def layer2_check(name, what, rundir, host, port, datadir):
    """The verdicts of one @LAYER2 dump."""
    paths = {k: os.path.join(rundir, f'dump-{name}-{k}') for k in ('ram.bin', 'pal.bin', 'regs.txt')}
    if not all(os.path.exists(p) for p in paths.values()):
        return [f'layer2    {name} MISSING']
    ram = open(paths['ram.bin'], 'rb').read()
    pal = open(paths['pal.bin'], 'rb').read()
    regs = dict(r.split('=') for r in open(paths['regs.txt']).read().split())
    kind, *rest = what
    out = []

    def verdict(label, ok):
        out.append(f'layer2    {name} {label} {"MATCH" if ok else "DIFFERENT"}')

    if kind == 'splash':
        verdict('pixels of the splash at its end', ram == splash())
        verdict(f'Layer 2 off and the tilemap on again (NR 0x69={regs["69"]}, NR 0x6B={regs["6b"]})',
                not int(regs['69'], 16) & 0x80 and regs['6b'] == 'c8')
        return out
    appid, *rest = rest
    app = info(host, port, appid)

    if kind == 'page':
        want = bytearray(len(ram))
        for slot in range(1, SLOTS + 1):
            x0, y0, w, h = thumb_rect(slot)
            if slot in app['shots']:
                thumb = open(os.path.join(datadir, app['username'], 'thumb', appid, str(slot)), 'rb').read()
                verdict(f'slot {slot} thumbnail file {w}x{h} ({len(thumb)} bytes)', len(thumb) == w * h)
                if len(thumb) != w * h:
                    continue
                pixels = {(x, y): thumb[y * w + x] for x in range(w) for y in range(h)}
                label = f'slot {slot} thumbnail'
            else:
                pixels = placeholder(w, h)
                label = f'slot {slot} placeholder'
            for (x, y), value in pixels.items():
                want[(x0 + x) * 256 + y0 + y] = value
            verdict(label, all(ram[(x0 + x) * 256 + y0 + y] == v for (x, y), v in pixels.items()))
        verdict('all other pixels 0', ram == bytes(want))
        verdict('default palette', pal == DEFAULT_PALETTE)
        verdict(f'mode 320x256, Layer 2 on (NR 0x70={regs["70"]}, NR 0x69={regs["69"]})',
                regs['70'] == '10' and int(regs['69'], 16) & 0x80)
    else:
        slot = rest[0]
        nxi = open(os.path.join(datadir, app['username'], 'nxi', appid, slot), 'rb').read()
        pixels = nxi[512:]
        verdict(f'slot {slot} pixels ({len(pixels)} bytes)', ram[:len(pixels)] == pixels)
        verdict(f'slot {slot} palette', pal == nxi_palette(nxi))
        mode = '10' if len(pixels) == 320 * 256 else '00'
        verdict(f'mode {"320x256" if mode == "10" else "256x192"}, Layer 2 on, tilemap off '
                f'(NR 0x70={regs["70"]}, NR 0x69={regs["69"]}, NR 0x6B={regs["6b"]})',
                regs['70'] == mode and int(regs['69'], 16) & 0x80 and not int(regs['6b'], 16) & 0x80)
    verdict(f'transparent and fallback black (NR 0x14={regs["14"]}, NR 0x4A={regs["4a"]})',
            regs['14'] == 'e3' and regs['4a'] == '00')
    return out


def layer2(scenario, rundir, host, port, datadir):
    checks = re.findall(r'^#layer2 (\S+) (.+)$', open(scenario).read(), re.MULTILINE)
    if not checks:
        print('layer2    no checks in the scenario')
        return 1
    lines = []
    for name, what in checks:
        lines += layer2_check(name, what.split(), rundir, host, port, datadir)
    print('\n'.join(lines))
    return 0 if all(line.endswith(' MATCH') for line in lines) else 1


# The box of BANK_ui (ui.h): ULA cells 1-30, the title bar, a blank row, the
# lines, a blank row, the buttons and the bottom row
BOX_LEFT, BOX_RIGHT = 1, 30
ULA_BAR, ULA_BRIGHT, ULA_FRAME, ULA_DIM = 0x47, 0x40, 0x78, 0x41
STRIPES = (0x42, 0x56, 0x74, 0x65, 0x68)


def modal_screen(lines, title, buttons, font):
    screen = bytearray(6912)
    rows = lines + 5
    top = (24 - rows) // 2
    bottom = top + rows - 1

    def pixels(x, y, rows8, attr):
        for line, value in enumerate(rows8):
            screen[((y & 0x18) << 8) | (line << 8) | ((y & 7) << 5) | x] = value
        if attr is not None:
            screen[6144 + y * 32 + x] = attr

    def text(x, y, value):
        for i, ch in enumerate(value):
            pixels(x + i, y, font[ord(ch) * 8:ord(ch) * 8 + 8], None)

    for x in range(BOX_LEFT, BOX_RIGHT + 1):
        screen[6144 + top * 32 + x] = ULA_BAR
    text(BOX_LEFT + 1, top, title)
    for i, attr in enumerate(STRIPES):
        pixels(BOX_RIGHT - 5 + i, top, [((2 << line) - 1) & 0xFF for line in range(8)], attr)
    for y in range(top + 1, bottom + 1):
        pixels(BOX_LEFT, y, [0x80] * 8, ULA_FRAME)
        pixels(BOX_RIGHT, y, [0x01] * 8, ULA_FRAME)
    for x in range(BOX_LEFT, BOX_RIGHT + 1):
        screen[((bottom & 0x18) << 8) | (7 << 8) | ((bottom & 7) << 5) | x] = 0xFF
        screen[6144 + bottom * 32 + x] = ULA_FRAME
    x = BOX_LEFT + 1
    for label, key, ink in buttons:
        for i in range(len(label) + 2):
            screen[6144 + (bottom - 1) * 32 + x + i] = ULA_DIM if ink == 'dim' else ULA_BAR
        text(x + 1, bottom - 1, label)
        at = label.lower().find(key)
        if at >= 0 and ink != 'dim':
            screen[6144 + (bottom - 1) * 32 + x + 1 + at] = ULA_BRIGHT | int(ink)
        x += len(label) + 3
    return bytes(screen)


def ula_rows(got, want):
    """The character rows where two ULA screens differ."""
    rows = set()
    for i in range(6912):
        if got[i] != want[i]:
            rows.add((i - 6144) // 32 if i >= 6144 else (i >> 11) * 8 + ((i >> 5) & 7))
    return sorted(rows)


def ula(scenario, rundir):
    checks = re.findall(r'^#ula (\S+)(.*)$', scenario, re.MULTILINE)
    lines = []
    for name, what in checks:
        path = os.path.join(rundir, f'dump-{name}.bin')
        if not os.path.exists(path):
            lines.append(f'ula       {name} MISSING')
            continue
        data = open(path, 'rb').read()
        if not what.split():
            want = bytes(6912)
            label = 'the ULA screen all 0'
        else:
            count, title, *buttons = what.split()
            title = title.replace('_', ' ')
            font = data[0x1C00:0x2000]
            want = modal_screen(int(count), title, [tuple(b.split(':')) for b in buttons], font)
            label = f'the box "{title}" with {count} lines and {" ".join(buttons)}, and nothing else'
            if not any(font[ord(ch) * 8:ord(ch) * 8 + 8] != bytes(8) for ch in title):
                label += ' (the font is empty)'
                want = None
        rows = ula_rows(data, want) if want else ['all']
        lines.append(f'ula       {name} {label} {"MATCH" if not rows else "DIFFERENT in rows " + str(rows)}')
    return lines


def after(scenario, rundir):
    text = open(scenario).read()
    lines = pointers(text, rundir) + ula(text, rundir)
    if lines:
        print('\n'.join(lines))
    return 0 if all(line.endswith(' MATCH') for line in lines) else 1


def listen(serve):
    """A free port, which the caller of this script reads from the output."""
    server = socket.socket()
    server.bind(('127.0.0.1', 0))
    server.listen()
    print(f'listening on 127.0.0.1:{server.getsockname()[1]}', flush=True)
    while True:
        serve(server.accept()[0])


def drop(host, port, stage, log_path):
    log = open(log_path, 'a', buffering=1)
    state = {'dropped': False}
    lock = threading.Lock()

    def first():
        with lock:
            if state['dropped']:
                return False
            state['dropped'] = True
            return True

    def close_both(client, upstream):
        log.write(f'{time.time():.3f} dropped {stage}\n')
        for sock in (client, upstream):
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            sock.close()

    def serve(client, dropping):
        if dropping and stage == 'connect':
            close_both(client, socket.socket())
            return
        upstream = socket.create_connection((host, port))
        for sock in (client, upstream):
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        seen = {'get': False, 'acks': 0, 'block': None}

        def from_client():
            line = b''
            try:
                while data := client.recv(4096):
                    line += data
                    lines = []
                    while b'\n' in line:
                        command, line = line.split(b'\n', 1)
                        lines.append(command.decode('latin-1').strip())
                    for command in lines:
                        if command:
                            log.write(f'{time.time():.3f} {command}\n')
                    if dropping and stage == 'request' and lines:
                        close_both(client, upstream)
                        return
                    if dropping and seen['get'] and any(c.startswith('!') for c in lines):
                        seen['acks'] += 1
                        if stage == 'midblock' and seen['acks'] == 1:
                            seen['block'] = 1000
                        if stage == 'between' and seen['acks'] == 2:
                            close_both(client, upstream)
                            return
                    if any(c.startswith('GET ') for c in lines):
                        seen['get'] = True
                    upstream.sendall(data)
            except OSError:
                pass
            upstream.close()

        def from_server():
            try:
                while data := upstream.recv(4096):
                    if seen['block'] is not None:
                        client.sendall(data[:seen['block']])
                        close_both(client, upstream)
                        return
                    client.sendall(data)
            except OSError:
                pass
            client.close()

        threading.Thread(target=from_client, daemon=True).start()
        threading.Thread(target=from_server, daemon=True).start()

    listen(lambda client: serve(client, first()))


def proxy(host, port, log_path, held=None, release=None):
    log = open(log_path, 'a', buffering=1)
    state = {'held': False}
    lock = threading.Lock()

    def serve(client):
        upstream = socket.create_connection((host, port))
        for sock in (client, upstream):
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        holding = threading.Event()

        def from_client():
            line = b''
            try:
                while data := client.recv(4096):
                    # As a connection that the ESP opened again after an idle time: .spun has asked for
                    # 16K blocks, and the server has not heard it
                    if os.environ.get('SPUN_TEST_SMALL_BLOCKS') and b'BLOCKSIZE ' in data:
                        data = re.sub(rb'BLOCKSIZE \d+\n', b'', data)
                        client.sendall(b'!\r\n')
                    line += data
                    while b'\n' in line:
                        command, line = line.split(b'\n', 1)
                        command = command.decode('latin-1').strip()
                        log.write(f'{time.time():.3f} {command}\n')
                        with lock:
                            if held and command.startswith(held) and not state['held']:
                                state['held'] = True
                                holding.set()
                    # After the log, so a command is in it before its reply can come
                    upstream.sendall(data)
            except OSError:
                pass
            upstream.close()

        def from_server():
            try:
                while data := upstream.recv(4096):
                    if re.fullmatch(rb'[A-Za-z]+_ERROR\r\n', data):
                        log.write(f'{time.time():.3f} < {data.decode("latin-1").strip()}\n')
                    if holding.is_set():
                        holding.clear()
                        half = len(data) // 2
                        client.sendall(data[:half])
                        data = data[half:]
                        while not os.path.exists(release):
                            time.sleep(0.01)
                    client.sendall(data)
            except OSError:
                pass
            client.close()

        threading.Thread(target=from_client, daemon=True).start()
        threading.Thread(target=from_server, daemon=True).start()

    listen(serve)


if __name__ == '__main__':
    what, args = sys.argv[1] if len(sys.argv) > 1 else '', sys.argv[2:]
    if what == 'rows' and len(args) == 2:
        expand(args[0], int(args[1]))
    elif what == 'appof' and len(args) == 4:
        print(request(args[0], int(args[1]), args[2])['apps'][int(args[3])]['id'])
    elif what == 'after' and len(args) == 2:
        sys.exit(after(*args))
    elif what == 'layer2' and len(args) == 5:
        sys.exit(layer2(args[0], args[1], args[2], int(args[3]), args[4]))
    elif what == 'drop' and len(args) == 4:
        drop(args[0], int(args[1]), *args[2:])
    elif what == 'proxy' and len(args) in (3, 5):
        proxy(args[0], int(args[1]), *args[2:])
    else:
        raise SystemExit(__doc__)
