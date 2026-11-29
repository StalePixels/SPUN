; The M_P3DOS calls that .spun makes itself, and their data. M_P3DOS takes data
; only at $4000-$BFE0; main memory ends below that (the build's main fence).
SECTION code_user

PUBLIC _fileTypes
PUBLIC _browserHelp
PUBLIC _dos_xdpb

_fileTypes:
   defb $ff
_browserHelp:
   defm "Go to the install dir, press SPACE."
   defb 13
   defm "K: new dir. EDIT: parent dir."
   defb 0

; unsigned int dos_xdpb(unsigned char drive) __z88dk_fastcall
; DOS_REF_XDPB ($0151) for drive 'A'-'P': hl = 1 if the drive has an XDPB, so is
; +3DOS; 0 for rc_nodrive ($16), a drive with none, such as FAT; $ffff on another error.
_dos_xdpb:
   push ix
   push iy
   ld iy,$5c3a                 ; ERR_NR, which IDE_ calls expect in IY
   ld a,l
   ld de,$0151                 ; DOS_REF_XDPB
   ld c,7                      ; RAM bank 7
   rst $08
   defb $94                    ; M_P3DOS
   pop iy
   pop ix
   ld hl,1
   ret c
   dec hl
   cp $16
   ret z
   dec hl
   ret
