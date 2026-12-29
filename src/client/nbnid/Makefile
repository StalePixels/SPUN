# A build named <name> (make NAME=<name>) reads its settings from .env.<name> (gitignored).
# .env.example lists the keys.
NAME ?= nbnid
ifneq ($(filter-out clean check-crypto crypto-%,$(or $(MAKECMDGOALS),all)),)
include .env.$(NAME)
endif

VERSION := $(shell cat VERSION)
BUILD_DIR := BUILD-$(NAME)
TMP_DIR := TMP-$(NAME)
CRYPTO_DIR := ../crypto
KEYFILE_DIR := ../keyfile
PAIR_DIR := ../pair
COMMON := ../../vendor/NBNtools/clients/common
# The container sees all of src, as the sources are in several of its directories
SRC_ROOT := $(abspath ../..)

Z88DK_IMAGE ?= z88dk/z88dk:latest
Z88DK_RUN = docker run --rm --user $(shell id -u):$(shell id -g) -e HOME=/tmp -v $(SRC_ROOT):$(SRC_ROOT) -w $(CURDIR)/$(1) $(Z88DK_IMAGE)

ZOPT ?= --max-allocs-per-node200000
CLIB = -clib=sdcc_iy -SO3 $(ZOPT) --opt-code-size
KEY_BYTES = $(shell echo '$(SERVER_KEY)' | sed 's/../0x&,/g')
CCFLAGS = +zxn -vn -startup=30 $(CLIB) -pragma-include:$(CURDIR)/zpragma.inc \
	'-DNBNID_VERSION="$(VERSION)"' '-DNBNID_SERVER="$(SERVER)"' '-DNBNID_PORT="$(PORT)"' \
	'-DNBNID_SERVER_KEY=$(KEY_BYTES)' '-DNBNID_QR_HOST="$(QR_HOST)"'

CRYPTO := $(wildcard $(CRYPTO_DIR)/*.c) $(wildcard $(CRYPTO_DIR)/*.asm)
CLIENT := $(wildcard *.c) $(wildcard $(PAIR_DIR)/*.c) $(wildcard $(KEYFILE_DIR)/*.c)
NBNTOOLS := $(addprefix $(COMMON)/,util.c uart.c net.c messages.asm)
SRC := $(CRYPTO) $(CLIENT) $(NBNTOOLS)
OBJ := $(addprefix $(TMP_DIR)/,$(addsuffix .o,$(notdir $(SRC))))
HEADERS := $(wildcard *.h $(CRYPTO_DIR)/*.h $(KEYFILE_DIR)/*.h $(PAIR_DIR)/*.h $(COMMON)/*.h)

all: $(BUILD_DIR)/nbnid

vpath %.c $(CRYPTO_DIR) $(KEYFILE_DIR) $(PAIR_DIR) $(COMMON)
vpath %.asm $(CRYPTO_DIR) $(COMMON)

settings:
	@echo '$(SERVER_KEY)' | grep -Eq '^[0-9a-f]{64}$$' || { echo 'SERVER_KEY in .env.$(NAME) must be 64 lower-case hex digits' >&2; exit 1; }
	@echo '$(QR_HOST)' | grep -Eq '^.{1,24}$$' || { echo 'QR_HOST in .env.$(NAME) must be 1 to 24 characters, to fit on a line with the slug' >&2; exit 1; }

# The crypto's C code is in an 8K page at $C000, which main maps in for the whole run
CRYPTO_BANK := 32
CCFLAGS += -DCRYPTO_BANK=$(CRYPTO_BANK)
BANKED := $(addprefix $(TMP_DIR)/,$(addsuffix .o,$(notdir $(filter-out %/hex.c,$(filter %.c,$(CRYPTO))))))
$(BANKED): SEGMENTS := $(foreach part,code const data bss,--$(part)segBANK_$(CRYPTO_BANK)_L)

$(TMP_DIR)/%.o: % $(HEADERS) zpragma.inc VERSION Makefile .env.$(NAME) | settings
	@mkdir -p $(TMP_DIR)
	$(call Z88DK_RUN,) zcc $(CCFLAGS) $(SEGMENTS) -c $< -o $@

# appmake names a dot command from -o, in capitals, so the link runs inside TMP_DIR
$(BUILD_DIR)/nbnid: $(OBJ)
	@mkdir -p $(BUILD_DIR)
	$(call Z88DK_RUN,$(TMP_DIR)) zcc $(CCFLAGS) -m $(notdir $(OBJ)) -onbnid -create-app -subtype=dotn -Cz"--fullsize --main-fence 0xBBD8"
	mv $(TMP_DIR)/nbnid $@

# The published test vectors, on z88dk-ticks. Each part is a program of its own: make -j8 check-crypto
CRYPTO_PARTS := 0 1 2 3 4 5 6 7
check-crypto: $(addprefix crypto-,$(CRYPTO_PARTS))

crypto-%: test/crypto.c $(CRYPTO) $(wildcard $(CRYPTO_DIR)/*.h)
	@mkdir -p TMP-crypto/$*
	$(call Z88DK_RUN,TMP-crypto/$*) sh -c 'zcc +test -vn -mz80n -compiler=sdcc -SO3 --opt-code-size -DPART=$* $(addprefix ../../,test/crypto.c $(CRYPTO)) -o crypto.bin && z88dk-ticks -mz80n -counter 4000000000 crypto.bin'

clean:
	rm -rf BUILD-* TMP-*

.DELETE_ON_ERROR:
.PHONY: all clean settings check-crypto
