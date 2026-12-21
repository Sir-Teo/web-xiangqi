# Emscripten build override for Pikafish -> threaded/single x scalar/SIMD/relaxed-SIMD WASM flavors
WASM_SIMD ?= no
ifeq ($(filter $(WASM_SIMD),no yes relaxed),)
$(error WASM_SIMD must be no, yes or relaxed)
endif

WASM_SIMD_SUFFIX = $(if $(filter yes,$(WASM_SIMD)),-simd,$(if $(filter relaxed,$(WASM_SIMD)),-relaxed-simd,))
WASM_SIMD_NAME = $(if $(filter yes,$(WASM_SIMD)),Simd,$(if $(filter relaxed,$(WASM_SIMD)),RelaxedSimd,))
ifeq ($(WASM_SINGLE_THREADED),yes)
EXE = pikafish-core-single$(WASM_SIMD_SUFFIX).js
WASM_EXPORT_NAME = PikafishCoreSingle$(WASM_SIMD_NAME)
else
EXE = pikafish-core$(WASM_SIMD_SUFFIX).js
WASM_EXPORT_NAME = PikafishCore$(WASM_SIMD_NAME)
endif

COMP = em++
CXX = em++
comp = clang
KERNEL = Emscripten
OS = Emscripten
# Not upstream's `wasm32`: its block adds -pthread and its own memory flags to every flavor.
arch = any
bits = 64
SUPPORTED_ARCH = true

# The SIMD flavors take upstream's wasm32 code paths: SSE4.1 through Emscripten's x86
# intrinsic headers, plus the wasm-specific NNUE sequences guarded by __wasm__.
ifneq ($(WASM_SIMD),no)
sse = yes
sse2 = yes
ssse3 = yes
sse41 = yes
endif

WASM_PROFILE ?= release
WASM_ALLOW_MEMORY_GROWTH ?= yes
WASM_INITIAL_MEMORY ?= 134217728
WASM_MAXIMUM_MEMORY ?= 1073741824
WASM_STACK_SIZE ?= 3145728
WASM_DEFAULT_PTHREAD_STACK_SIZE ?= $(WASM_STACK_SIZE)
WASM_PTHREAD_POOL_SIZE ?= 12
WASM_ENABLE_LTO ?= yes
WASM_DISABLE_RTTI ?= yes
# use: optimise with the checked-in profile. generate: instrument, to record a new one.
WASM_PGO ?= use
ifeq ($(filter $(WASM_PGO),use generate no),)
$(error WASM_PGO must be use, generate or no)
endif

# Direct make invocations must not silently turn a typo into a debug build or
# disable an optimization. Keep the accepted values aligned with the wrapper.
ifneq ($(WASM_PROFILE),release)
ifneq ($(WASM_PROFILE),debug)
$(error WASM_PROFILE must be release or debug)
endif
endif
validate_wasm_boolean = $(if $(and $(filter 1,$(words $($(1)))),$(filter yes no true false 1 0,$($(1)))),,$(error $(1) must be yes/no true/false or 1/0))
$(foreach setting,WASM_ALLOW_MEMORY_GROWTH WASM_ENABLE_LTO WASM_DISABLE_RTTI,$(call validate_wasm_boolean,$(setting)))

# zstd ships an x86_64 asm file that cannot be assembled for wasm.
SRCS := $(filter-out ./external/decompress/huf_decompress_amd64.S external/decompress/huf_decompress_amd64.S, $(SRCS))
OBJS := $(filter-out huf_decompress_amd64.o, $(OBJS))

# popcnt is a core wasm instruction, so every flavor gets it.
EM_CXXFLAGS += -DUSE_POPCNT -DUSE_SLOPPY_ATOMICS -DPOSIXALIGNEDALLOC -funroll-loops
ifneq ($(filter 1 yes true,$(WASM_DISABLE_RTTI)),)
EM_CXXFLAGS += -fno-rtti
endif
EM_LDFLAGS += --pre-js emscripten/pre.js
ifneq ($(filter 1 yes true,$(WASM_ALLOW_MEMORY_GROWTH)),)
EM_LDFLAGS += -s ALLOW_MEMORY_GROWTH=1
else
EM_LDFLAGS += -s ALLOW_MEMORY_GROWTH=0
endif
EM_LDFLAGS += -s INITIAL_MEMORY=$(WASM_INITIAL_MEMORY)
EM_LDFLAGS += -s MAXIMUM_MEMORY=$(WASM_MAXIMUM_MEMORY)
EM_LDFLAGS += -s STACK_SIZE=$(WASM_STACK_SIZE)
EM_LDFLAGS += -s ENVIRONMENT=web,worker,node
EM_LDFLAGS += -s EXIT_RUNTIME=0
EM_LDFLAGS += -s NO_FILESYSTEM=0
EM_LDFLAGS += -s MODULARIZE=1
EM_LDFLAGS += -s EXPORT_NAME=\"$(WASM_EXPORT_NAME)\"
EM_LDFLAGS += -sEXPORTED_RUNTIME_METHODS=['ccall','FS']
ifeq ($(WASM_PGO),generate)
EM_LDFLAGS += -sEXPORTED_FUNCTIONS=['_main','_command','___llvm_profile_write_file']
else
EM_LDFLAGS += -sEXPORTED_FUNCTIONS=['_main','_command']
endif
# Emscripten's default list (src/settings.js) plus the two templates/pikafish.js passes, which
# 6.0.2 dropped from it. Without mainScriptUrlOrBlob pthread workers load `undefined` and the
# threaded core never answers `readyok`.
EM_LDFLAGS += -sINCOMING_MODULE_JS_API=['ENVIRONMENT','arguments','canvas','dynamicLibraries','elementPointerLock','instantiateWasm','locateFile','monitorRunDependencies','noExitRuntime','noInitialRun','onAbort','onExit','onRuntimeInitialized','postRun','preInit','preRun','print','printErr','setStatus','statusMessage','stderr','stdin','stdout','thisProgram','wasm','websocket','mainScriptUrlOrBlob','wasmBinary']

ifeq ($(WASM_SIMD),yes)
EM_CXXFLAGS += -msimd128
EM_LDFLAGS += -msimd128
endif
ifeq ($(WASM_SIMD),relaxed)
# No contraction: relaxed SIMD would fuse multiply-adds (f64x2.relaxed_madd) only where the
# CPU has FMA, so the WDL model behind reported centipawns would differ between machines.
EM_CXXFLAGS += -msimd128 -mrelaxed-simd -ffp-contract=off
EM_LDFLAGS += -msimd128 -mrelaxed-simd
endif

ifeq ($(WASM_SINGLE_THREADED),yes)
EM_CXXFLAGS += -D__EMSCRIPTEN_SINGLE_THREADED__
else
EM_CXXFLAGS += -pthread -Wno-pthreads-mem-growth
EM_LDFLAGS += -pthread -Wno-pthreads-mem-growth
EM_LDFLAGS += -s DEFAULT_PTHREAD_STACK_SIZE=$(WASM_DEFAULT_PTHREAD_STACK_SIZE)
# A JS expression: the wrapper asks for fewer workers when the engine will run few threads.
EM_LDFLAGS += -s 'PTHREAD_POOL_SIZE=Module["pthreadPoolSize"]||$(WASM_PTHREAD_POOL_SIZE)'
endif

ifeq ($(WASM_PROFILE),release)
EM_CXXFLAGS += -O3 -DNDEBUG
EM_LDFLAGS += -O3 -s ASSERTIONS=0
ifneq ($(filter 1 yes true,$(WASM_ENABLE_LTO)),)
EM_CXXFLAGS += -flto
EM_LDFLAGS += -flto
endif
ifeq ($(WASM_PGO),use)
EM_CXXFLAGS += -fprofile-use=emscripten/pikafish.profdata
EM_LDFLAGS += -fprofile-use=emscripten/pikafish.profdata
endif
ifeq ($(WASM_PGO),generate)
EM_CXXFLAGS += -fprofile-generate
EM_LDFLAGS += -fprofile-generate
endif
else
EM_CXXFLAGS += -g
EM_LDFLAGS += -g -s ASSERTIONS=1
endif

EXTRACXXFLAGS += $(EM_CXXFLAGS)
EXTRALDFLAGS += $(EM_LDFLAGS)
