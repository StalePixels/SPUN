; All of it is in main memory, which stays paged in, and it uses only I/O ports and its own
; variables: no nextreg and nothing in $4000-$7FFF, where the NBN block is paged during a read.
SECTION code_user

PUBLIC _im2_table
PUBLIC _isr_ula
PUBLIC _isr_spurious
PUBLIC _ptr_x
PUBLIC _ptr_y
PUBLIC _mouse_btn
PUBLIC _mouse_last_x
PUBLIC _mouse_last_y
PUBLIC _ptr_hide
PUBLIC pad_on
PUBLIC pad_last

; 16 vectors at the top of main memory, so on a 32-byte boundary, and the mouse
; variables below them; the stack starts below those (REGISTER_SP = $BFD8)
defc _im2_table = $BFE0
defc _ptr_x = $BFD8
defc _ptr_y = $BFDA
defc _mouse_btn = $BFDC
defc _mouse_last_x = $BFDD
defc _mouse_last_y = $BFDE
; Set by a key, cleared when the mouse moves; the pointer is not shown while it is set
defc _ptr_hide = $BFDF

defc POINTER_PATTERN = 63
; Rows 1-30 of the tilemap: rows 0 and 31 are outside the picture on a 60 Hz display
defc POINTER_TOP = 8
defc POINTER_BOTTOM = 247
; Frames a held direction waits before it repeats, then between repeats
defc PAD_DELAY = 20
defc PAD_REPEAT = 4

_isr_ula:
   push af
   push bc
   push de
   push hl
   call mouse
   pop hl
   pop de
   pop bc
   pop af
   ei
   reti

_isr_spurious:
   ei
   reti

; The Kempston counters wrap at 256, so the change since the last read is a signed
; byte. Their Y goes up when the mouse moves up; the screen Y goes down.
mouse:
   ld bc,$FBDF
   in a,(c)
   ld hl,_mouse_last_x
   ld e,a
   sub (hl)
   ld (hl),e
   call nz,moved
   ld e,a
   ld d,0
   bit 7,a
   jr z,x_add
   dec d
x_add:
   ld hl,(_ptr_x)
   add hl,de
   bit 7,h
   jr z,x_low
   ld hl,0
x_low:
   ld de,320
   push hl
   or a
   sbc hl,de
   pop hl
   jr c,x_set
   ld hl,319
x_set:
   ld (_ptr_x),hl

   ld bc,$FFDF
   in a,(c)
   ld hl,_mouse_last_y
   ld e,a
   sub (hl)
   ld (hl),e
   call nz,moved
   neg
   ld e,a
   ld d,0
   bit 7,a
   jr z,y_add
   dec d
y_add:
   ld hl,(_ptr_y)
   add hl,de
   bit 7,h
   jr nz,y_top
   ld a,h
   or a
   jr nz,y_bottom
   ld a,l
   cp POINTER_TOP
   jr c,y_top
   cp POINTER_BOTTOM + 1
   jr c,y_set
y_bottom:
   ld hl,POINTER_BOTTOM
   jr y_set
y_top:
   ld hl,POINTER_TOP
y_set:
   ld (_ptr_y),hl

   ld bc,$FADF
   in a,(c)
   ld (_mouse_btn),a

   ld a,(pad_on)
   or a
   call nz,pad

   ld bc,$303B
   xor a
   out (c),a
   ld a,(_ptr_x)
   out ($57),a
   ld a,(_ptr_y)
   out ($57),a
   ld a,(_ptr_x + 1)
   and 1
   out ($57),a
   ld a,(_ptr_hide)
   or a
   ld a,$80 | POINTER_PATTERN
   jr z,ptr_show
   ld a,POINTER_PATTERN
ptr_show:
   out ($57),a
   ret

moved:
   push af
   xor a
   ld (_ptr_hide),a
   pop af
   ret

; Joystick 1 as a mouse: a direction moves the pointer half a tilemap cell, 2 pixels across or 4
; down, and B or C presses the left button. The port is active high, the mouse buttons active low
pad:
   ld bc,$001F
   in a,(c)
   ld e,a
   and $30
   jr z,pad_dir
   ld hl,_mouse_btn
   res 1,(hl)
pad_dir:
   ld a,e
   and $0F
   ld hl,pad_last
   cp (hl)
   ld (hl),a
   jr z,pad_held
   or a
   ret z
   ld a,PAD_DELAY
   ld (pad_wait),a
   jr pad_step
pad_held:
   or a
   ret z
   ld hl,pad_wait
   dec (hl)
   ret nz
   ld (hl),PAD_REPEAT
pad_step:
   call moved
   ld hl,(_ptr_x)
   bit 0,e
   jr z,pad_left
   ld bc,2
   add hl,bc
   ld bc,320
   push hl
   or a
   sbc hl,bc
   pop hl
   jr c,pad_x
   ld hl,319
   jr pad_x
pad_left:
   bit 1,e
   jr z,pad_x
   ld bc,-2
   add hl,bc
   jr c,pad_x
   ld hl,0
pad_x:
   ld (_ptr_x),hl

   ld a,(_ptr_y)
   bit 2,e
   jr z,pad_up
   add a,4
   cp POINTER_BOTTOM + 1
   jr c,pad_y
   ld a,POINTER_BOTTOM
   jr pad_y
pad_up:
   bit 3,e
   jr z,pad_y
   sub 4
   cp POINTER_TOP
   jr nc,pad_y
   ld a,POINTER_TOP
pad_y:
   ld (_ptr_y),a
   ret

SECTION bss_user

; Set by im2_on when NR 0x05 puts joystick 1 on port 0x1F
pad_on:   defb 0
pad_last: defb 0
pad_wait: defb 0

