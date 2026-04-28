# NES Emulator

A fully functional **Nintendo Entertainment System (NES) emulator** built from scratch in vanilla JavaScript. Runs in the browser with zero dependencies — no frameworks, no build tools, no WebAssembly.

## Features

- **MOS 6502 CPU** — Complete instruction set (56 official opcodes, 13 addressing modes, undocumented NOPs)
- **2C02 PPU** — Scanline-accurate rendering with background tiles, 8×8/8×16 sprites, and palette management
- **iNES ROM Parser** — Parses the standard `.nes` file format (header, trainer detection, PRG/CHR extraction)
- **4 Mapper Implementations** — NROM (0), MMC1 (1), UxROM (2), CNROM (3) — covering ~85% of the NES library
- **Controller Emulation** — Serial shift register joypad with keyboard and on-screen touch button support
- **Real-time Debug Panel** — Live CPU register display (PC, A, X, Y, SP, flags, frame, scanline)
- **Responsive UI** — Works on desktop and mobile browsers

## Architecture

```
┌────────────────────────────────────────────────────┐
│                   Memory Bus                        │
│                   (bus.js)                          │
│                                                     │
│  $0000─$1FFF    $2000─$3FFF    $4016    $8000─$FFFF │
│  ┌──────────┐   ┌──────────┐   ┌────┐   ┌────────┐ │
│  │  2KB RAM │   │ PPU Regs │   │Ctrl│   │  Cart  │ │
│  └──────────┘   └────┬─────┘   └──┬─┘   └───┬────┘ │
└──────────────────────┼────────────┼──────────┼──────┘
                       │            │          │
                  ┌────┴─────┐  ┌──┴───┐  ┌──┴──────────┐
                  │   PPU    │  │ Ctrl │  │  Cartridge   │
                  │ (ppu.js) │  │      │  │(cartridge.js)│
                  │          │  │      │  │              │
                  │ VRAM     │  │Shift │  │ PRG/CHR ROM  │
                  │ OAM      │  │ Reg  │  │ Mapper 0-3   │
                  │ Palette  │  │      │  │ Mirroring    │
                  │ Renderer │  └──────┘  └──────────────┘
                  └──────────┘
                       │
                  ┌────┴─────┐
                  │  Canvas  │
                  │ 256×240  │
                  └──────────┘
```

### Module Dependency Graph

```
main.js ──→ emulator.js ──→ bus.js
         │              ├──→ cartridge.js ──→ ui.js (log)
         │              ├──→ ppu.js ──→ constants.js
         │              ├──→ cpu.js ──→ constants.js, ui.js
         │              ├──→ controller.js
         │              └──→ ui.js
         └──→ ui.js ──→ constants.js
```

## Project Structure

```
nes/
├── index.html          # HTML shell (no inline JS/CSS)
├── css/
│   └── style.css       # Complete design system
├── js/
│   ├── constants.js    # NES palette, timing, hex utilities
│   ├── bus.js          # Memory bus (address decoding)
│   ├── cartridge.js    # iNES parser + mapper bank switching
│   ├── ppu.js          # Picture Processing Unit (renderer)
│   ├── cpu.js          # MOS 6502 CPU (full instruction set)
│   ├── controller.js   # Joypad shift register
│   ├── emulator.js     # Frame loop + system assembly
│   ├── ui.js           # DOM wiring, logging, input handling
│   └── main.js         # Entry point
└── README.md
```

## How It Works — Building Process

### Step 1: ROM Parsing (`cartridge.js`)

When a `.nes` file is dropped, the **Cartridge** module parses the 16-byte iNES header:

```
Bytes 0-3:  "NES\x1A"     ← Magic number validation
Byte 4:     PRG banks      ← Number of 16KB program ROM banks
Byte 5:     CHR banks      ← Number of 8KB character ROM banks (0 = RAM)
Byte 6-7:   Flags          ← Mapper number, mirroring mode, trainer flag
```

PRG ROM (game code) and CHR ROM (tile graphics) are sliced from the binary. The mapper number determines which bank-switching logic to use at runtime.

### Step 2: System Assembly (`emulator.js`, `bus.js`)

The **Bus** connects all components via memory-mapped I/O — exactly how the real NES hardware works:

| Address Range | Component | Purpose |
|---|---|---|
| `$0000–$1FFF` | RAM | 2KB mirrored 4× |
| `$2000–$3FFF` | PPU | 8 registers mirrored |
| `$4014` | PPU DMA | Sprite OAM transfer |
| `$4016–$4017` | Controller | Joypad serial port |
| `$8000–$FFFF` | Cartridge | PRG ROM (mapper-controlled) |

### Step 3: CPU Execution (`cpu.js`)

The **6502 CPU** reads the reset vector from `$FFFC` and begins executing instructions. Each `step()`:

1. Check for pending NMI (from PPU vblank)
2. Fetch opcode byte from `[PC]`
3. Decode addressing mode + operation via a 256-case switch
4. Execute: read operand → compute → write result → update flags
5. Return cycle count for PPU synchronization

**Addressing modes implemented:** Immediate, Zero Page, Zero Page X/Y, Absolute, Absolute X/Y, Indexed Indirect, Indirect Indexed, Relative, Implied, Accumulator.

### Step 4: PPU Rendering (`ppu.js`)

The **PPU** ticks 3× per CPU cycle, rendering one pixel per tick on visible scanlines:

1. **Background**: Fetch nametable byte → attribute byte → pattern table tiles → shift into 16-bit shift registers → output 2-bit pixel + 2-bit palette
2. **Sprites**: Evaluate OAM at cycle 257 to find up to 8 sprites on the current scanline → fetch pattern data → apply horizontal/vertical flip
3. **Compositing**: Priority multiplexer combines BG and sprite pixels per the NES hardware priority rules
4. **VBlank**: At scanline 241, set the VBlank flag and fire NMI to the CPU

The final 256×240 framebuffer is flushed to an HTML Canvas via `putImageData()`.

### Step 5: Controller Input (`controller.js`)

The NES controller uses a **serial shift register** protocol:

1. Game writes `1` then `0` to `$4016` (strobe)
2. This latches all 8 button states into a shift register
3. Each subsequent read from `$4016` returns one button bit and shifts right
4. Button order: A → B → Select → Start → Up → Down → Left → Right

### Step 6: Frame Loop (`emulator.js`)

Each `requestAnimationFrame` callback runs one full NTSC frame:
- Execute **29,781 CPU cycles** (1.79 MHz ÷ 60 fps)
- For each CPU cycle, tick the PPU **3 times** (5.37 MHz PPU clock)
- After the frame, PPU calls `renderFrame()` to blit pixels to the canvas

## How to Run

ES modules require a local HTTP server. Any of these will work:

```bash
# Option 1: Node.js
npx serve .

# Option 2: Python
python -m http.server 8080

# Option 3: VS Code
# Install "Live Server" extension → right-click index.html → "Open with Live Server"
```

Then open `http://localhost:8080` (or the port shown) and drop a `.nes` ROM file.

### Keyboard Controls

| NES Button | Keyboard Key |
|---|---|
| A | `Z` |
| B | `X` |
| Start | `Enter` |
| Select | `Shift` |
| D-Pad | Arrow keys |

## Supported Mappers

| Mapper | Name | Games |
|---|---|---|
| 0 | NROM | Donkey Kong, Super Mario Bros, Pac-Man |
| 1 | MMC1 | Legend of Zelda, Metroid, Mega Man 2 |
| 2 | UxROM | Contra, Castlevania, Duck Tales |
| 3 | CNROM | Paperboy, Gradius, Spy Hunter |

## Technical Stats

- **~1,200 lines** of JavaScript (no dependencies)
- **56 official** + **~20 undocumented** 6502 opcodes
- **13 addressing modes**
- **Scanline-accurate** PPU with background + sprite rendering
- **60 fps** frame-locked via `requestAnimationFrame`
- **29,781 CPU cycles/frame** × **3 PPU ticks/cycle** = **~89,343 PPU operations/frame**

## Resume Bullet Points

> **Built a browser-based NES emulator from scratch** in vanilla JavaScript, implementing a cycle-accurate MOS 6502 CPU (56 opcodes, 13 addressing modes), scanline-accurate PPU renderer, and 4 cartridge mappers — running at 60fps with zero dependencies.

> **Designed a modular architecture** with 9 ES modules mirroring real NES hardware topology (Bus, CPU, PPU, Cartridge, Controller), enabling clean separation of concerns and independent testability.

> **Implemented the NES memory bus** with address-decoded routing across 5 hardware components, including memory-mapped I/O for PPU registers, OAM DMA transfers, and serial joypad communication.

## License

MIT
