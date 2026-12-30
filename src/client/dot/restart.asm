; Starts a dotn command again from its file, as NextZXOS's .$ starts another one: the file is read over
; $2000 and entered there, so NextZXOS's return address stays on the stack. All of it is in the first 8K,
; which is never paged out
SECTION rodata_dot

PUBLIC _restart_patch, _restart_line
; restart_patch.py writes both after the link, from the map
_restart_patch: defw 0          ; the exit code's LD HL,(__return_status)
_restart_line:  defw 0          ; the crt's __command_line

SECTION code_dot

PUBLIC _restart_arm, _restart_seen

defc STUB = $4000
defc ATTR = $5800

; Runs from the pixels of row 0, which arm hides with ink the same as paper, after the crt has freed the banks
; and put back the MMU and BASIC's stack. An error goes back to NextZXOS with Fc and A
stub:
   ld hl,$2000
   ld b,h
   ld c,l
stub_handle:
   ld a,0
   rst 8
   defb $9d                     ; F_READ
   ret c
stub_line:
   ld bc,0
   ld h,b
   ld l,c
   jp $2000
stub_end:

; bool restart_arm(unsigned char *file) __z88dk_fastcall: true when the exit will start file. Every file is
; closed, so F_OPEN gives the handle that M_GETHANDLE names, and BASIC's page 10 is at $4000
_restart_arm:
   push ix
   push iy
   ld a,'*'
   ld b,1
   rst 8
   defb $9a                     ; F_OPEN
   ld l,0
   jr c,arm_end
   ld (stub_handle+1),a
   rst 8
   defb $8d                     ; M_GETHANDLE
   ld hl,stub_handle+1
   cp (hl)
   jr z,arm_same
   ld a,(hl)
   rst 8
   defb $9b                     ; F_CLOSE
   ld l,0
   jr arm_end
arm_same:
   ld hl,0
   rst 8
   defb $95                     ; M_ERRH: the old handler goes with the old code
   ld hl,(_restart_line)
   ld a,(hl)
   inc hl
   ld h,(hl)
   ld l,a
   ld (stub_line+1),hl

   ld hl,ATTR
   ld b,32
mask:
   ld a,(hl)
   and $38
   ld c,a
   rrca
   rrca
   rrca
   or c
   ld c,a
   ld a,(hl)
   and $40
   or c
   ld (hl),a
   inc hl
   djnz mask

   ld hl,stub
   ld de,STUB
   ld bc,stub_end-stub
   ldir

   ld hl,(_restart_patch)
   ld (hl),$c3
   inc hl
   ld (hl),STUB % 256
   inc hl
   ld (hl),STUB / 256
   ld l,1
arm_end:
   pop iy
   pop ix
   ret

; bool restart_seen(void): true when a restart started this run. It takes the stub off the screen, so the
; next run does not see it
_restart_seen:
   ld hl,STUB
   ld de,stub
   ld b,stub_end-stub
seen_loop:
   ld a,l
   cp stub_handle+1-stub
   jr z,seen_next
   cp stub_line+1-stub
   jr z,seen_next
   cp stub_line+2-stub
   jr z,seen_next
   ld a,(de)
   cp (hl)
   ld a,0
   jr nz,seen_end
seen_next:
   inc hl
   inc de
   djnz seen_loop
   ld hl,STUB
   ld b,stub_end-stub
seen_wipe:
   ld (hl),0
   inc hl
   djnz seen_wipe
   ld a,1
seen_end:
   ld l,a
   ret
