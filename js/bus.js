/**
 * bus.js — NES Memory Bus
 *
 * The central interconnect that routes CPU reads/writes to the correct
 * hardware component based on the address:
 *
 *   $0000–$1FFF  →  2KB Internal RAM (mirrored every $0800)
 *   $2000–$3FFF  →  PPU registers (mirrored every 8 bytes)
 *   $4014        →  OAM DMA (write triggers 256-byte DMA to PPU OAM)
 *   $4016        →  Controller port 1 (read/write)
 *   $4017        →  Controller port 2 (read only here)
 *   $8000–$FFFF  →  Cartridge PRG ROM (mapper-controlled)
 */
export class Bus {
  constructor() {
    /** @type {Uint8Array} 2KB of internal RAM ($0000–$07FF, mirrored to $1FFF) */
    this.ram = new Uint8Array(0x800);

    /** @type {?object} References set after construction by the emulator */
    this.cpu = null;
    this.ppu = null;
    this.cart = null;
    this.ctrl = null;
  }

  /**
   * Read a single byte from the memory map.
   * @param {number} addr 16-bit address
   * @returns {number} 8-bit value
   */
  read(addr) {
    addr &= 0xFFFF;
    if (addr < 0x2000) return this.ram[addr & 0x7FF];
    if (addr < 0x4000) return this.ppu.readReg(addr & 7);
    if (addr === 0x4016) return this.ctrl.read(0);
    if (addr === 0x4017) return this.ctrl.read(1);
    if (addr >= 0x8000) return this.cart.readPRG(addr);
    return 0;
  }

  /**
   * Write a single byte to the memory map.
   * @param {number} addr 16-bit address
   * @param {number} val  8-bit value
   */
  write(addr, val) {
    addr &= 0xFFFF;
    val &= 0xFF;
    if (addr < 0x2000) { this.ram[addr & 0x7FF] = val; return; }
    if (addr < 0x4000) { this.ppu.writeReg(addr & 7, val); return; }
    if (addr === 0x4014) { this.ppu.oamDMA(val, this); return; }
    if (addr === 0x4016) { this.ctrl.write(val); return; }
    if (addr >= 0x8000) { this.cart.writePRG(addr, val); return; }
  }

  /**
   * Read a 16-bit little-endian word (used for vectors & indirect addressing).
   * @param {number} addr 16-bit base address
   * @returns {number} 16-bit value
   */
  read16(addr) {
    return this.read(addr) | (this.read((addr + 1) & 0xFFFF) << 8);
  }
}
