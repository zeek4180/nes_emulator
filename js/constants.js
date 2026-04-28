/**
 * constants.js — NES hardware constants & utility functions
 *
 * Contains the canonical 64-color NES palette (2C02),
 * timing constants, and low-level formatting helpers
 * used across every other module.
 */

// ─── 2C02 PPU Color Palette ─────────────────────────────────────────────────
// 64 RGB colors that map NES palette indices → 24-bit colors.
// Organized in 4 rows of 16 (emphasis bits ignored for simplicity).
export const NES_PALETTE = [
  0x626262, 0x001FB2, 0x2404C8, 0x520096, 0x730074, 0x800024, 0x730B00, 0x522800,
  0x244400, 0x005700, 0x005C00, 0x005324, 0x003C74, 0x000000, 0x000000, 0x000000,
  0xABABAB, 0x0D57FF, 0x4B30FF, 0x8A13FF, 0xBC08D6, 0xD21269, 0xC72E00, 0x9D5400,
  0x607B00, 0x209800, 0x00A300, 0x009942, 0x007DB4, 0x000000, 0x000000, 0x000000,
  0xFFFFFF, 0x53AEFF, 0x9085FF, 0xD365FF, 0xFF57FF, 0xFF5DCF, 0xFF7757, 0xFA9E00,
  0xBDC700, 0x7AE700, 0x43F611, 0x26EF7E, 0x2CD5F6, 0x4E4E4E, 0x000000, 0x000000,
  0xFFFFFF, 0xB6DEFB, 0xC9CAFF, 0xE2C3FF, 0xF8C3FF, 0xFEC4EA, 0xFECCC5, 0xF7D8A5,
  0xE4E594, 0xCFEF96, 0xBDF4AB, 0xB3F3CC, 0xB5EBF2, 0xB8B8B8, 0x000000, 0x000000
];

// ─── Timing ──────────────────────────────────────────────────────────────────
// NTSC NES: 1 frame = 262 scanlines × 341 dots ÷ 3 PPU-per-CPU = 29780.67 cycles
export const CYCLES_PER_FRAME = 29781;

// ─── Hex Formatting ──────────────────────────────────────────────────────────
export function hex8(v) {
  return (v & 0xFF).toString(16).toUpperCase().padStart(2, '0');
}

export function hex16(v) {
  return (v & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
}

// ─── Bit Manipulation ───────────────────────────────────────────────────────
// Reverses the bits of a byte (used for horizontal sprite flipping).
export function reverseByte(b) {
  b = (b & 0xF0) >> 4 | (b & 0x0F) << 4;
  b = (b & 0xCC) >> 2 | (b & 0x33) << 2;
  b = (b & 0xAA) >> 1 | (b & 0x55) << 1;
  return b;
}
