#pragma output REGISTER_SP = 0xBFD8
#pragma output CLIB_EXIT_STACK_SIZE = 1
// Holds BASIC's screen while the pairing screen shows (../pair/screen.c)
#pragma output DOTN_NUM_EXTRA = 1
// The page of CRYPTO_BANK (Makefile)
#pragma output DOTN_LAST_PAGE = 64
// WORKAROUND(z88dk bank-array-integer-range): the plain form has no origin here. The default one carries the
// bank's page in bits 16 to 23, and z80asm warns at each array in the bank
#pragma output CRT_ORG_BANK_32_L = 0xC000
#pragma printf = "%s"
