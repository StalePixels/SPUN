; uint8_t fe_mul_byte(uint8_t *into, const uint8_t *from, uint8_t by)
; The product, the byte already there and the carry fit in 16 bits, so add de,a never overflows.
; It takes the same time for all values

SECTION code_user

PUBLIC _fe_mul_byte

_fe_mul_byte:
   push ix
   ld ix,4
   add ix,sp
   ld l,(ix+0)
   ld h,(ix+1)
   ld c,(ix+2)
   ld b,(ix+3)
   ld a,(ix+4)
   ld ixl,a
   ld ixh,0

REPT 32
   ld a,(bc)
   inc bc
   ld e,a
   ld d,ixl
   mul d,e
   ld a,(hl)
   add de,a
   ld a,ixh
   add de,a
   ld (hl),e
   inc hl
   ld ixh,d
ENDR

   ld a,ixh
   ld l,a
   pop ix
   ret
