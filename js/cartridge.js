/**
 * cartridge.js — iNES ROM Parser & Mapper Implementations
 *
 * Parses the iNES file format and implements bank-switching for:
 *   Mapper 0 (NROM), 1 (MMC1), 2 (UxROM), 3 (CNROM)
 */
import { log } from './ui.js';

export class Cartridge {
  constructor(data) {
    const hdr = data.slice(0, 16);
    if (hdr[0] !== 0x4E || hdr[1] !== 0x45 || hdr[2] !== 0x53 || hdr[3] !== 0x1A) {
      throw new Error('Invalid iNES header');
    }
    this.prgBanks = hdr[4];
    this.chrBanks = hdr[5];
    const mapper = ((hdr[6] >> 4) & 0xF) | (hdr[7] & 0xF0);
    const hasTrainer = !!(hdr[6] & 0x04);
    const off = 16 + (hasTrainer ? 512 : 0);
    this.prgROM = data.slice(off, off + this.prgBanks * 0x4000);
    const chrOff = off + this.prgBanks * 0x4000;
    this.chrROM = this.chrBanks > 0 ? data.slice(chrOff, chrOff + this.chrBanks * 0x2000) : new Uint8Array(0x2000);
    this.chrRAM = this.chrBanks === 0;
    this.mirroring = (hdr[6] & 1) ? 'vertical' : 'horizontal';
    this.mapper = mapper;
    this.prgBank = 0; this.prgBank2 = this.prgBanks - 1;
    this.chrBank0 = 0; this.chrBank1 = 1;
    // MMC1
    this.mmc1Shift = 0x10; this.mmc1Ctrl = 0; this.mmc1PrgMode = 3;
    this.mmc1Chr0 = 0; this.mmc1Chr1 = 0; this.mmc1Prg = 0;
    // UxROM
    this.uxPrgBank = 0;
    log(`Mapper ${mapper}, PRG:${this.prgBanks}×16KB, CHR:${this.chrBanks > 0 ? this.chrBanks + '×8KB' : 'RAM'}`, 'ok');
  }

  readPRG(addr) {
    if (this.mapper === 0) {
      if (this.prgBanks === 1) return this.prgROM[(addr - 0x8000) & 0x3FFF];
      return this.prgROM[addr - 0x8000];
    }
    if (this.mapper === 1) {
      if (addr < 0xC000) return this.prgROM[this.mmc1Prg * 0x4000 + (addr - 0x8000)];
      return this.prgROM[(this.prgBanks - 1) * 0x4000 + (addr - 0xC000)];
    }
    if (this.mapper === 2) {
      if (addr >= 0xC000) return this.prgROM[(this.prgBanks - 1) * 0x4000 + (addr - 0xC000)];
      return this.prgROM[this.uxPrgBank * 0x4000 + (addr - 0x8000)];
    }
    if (this.mapper === 3) {
      if (this.prgBanks === 1) return this.prgROM[(addr - 0x8000) & 0x3FFF];
      return this.prgROM[addr - 0x8000];
    }
    if (this.prgBanks === 1) return this.prgROM[(addr - 0x8000) & 0x3FFF];
    return this.prgROM[addr - 0x8000] || 0;
  }

  writePRG(addr, val) {
    if (this.mapper === 1) { this.mmc1Write(addr, val); return; }
    if (this.mapper === 2) { this.uxPrgBank = val & 0xF; return; }
    if (this.mapper === 3) { this.chrBank0 = (val & 3) * 0x2000; }
  }

  mmc1Write(addr, val) {
    if (val & 0x80) { this.mmc1Shift = 0x10; this.mmc1Ctrl |= 0xC; return; }
    const done = this.mmc1Shift & 1;
    this.mmc1Shift = (this.mmc1Shift >> 1) | ((val & 1) << 4);
    if (!done) return;
    const reg = (addr >> 13) & 3;
    if (reg === 0) this.mmc1Ctrl = this.mmc1Shift;
    else if (reg === 1) this.mmc1Chr0 = this.mmc1Shift;
    else if (reg === 2) this.mmc1Chr1 = this.mmc1Shift;
    else this.mmc1Prg = this.mmc1Shift & 0xF;
    this.mmc1Shift = 0x10;
    const m = this.mmc1Ctrl & 3;
    this.mirroring = m === 2 ? 'vertical' : m === 3 ? 'horizontal' : 'single';
  }

  readCHR(addr) {
    if (this.chrRAM) return this.chrROM[addr & 0x1FFF];
    if (this.mapper === 3) return this.chrROM[this.chrBank0 + (addr & 0x1FFF)];
    if (this.mapper === 1) {
      if (addr < 0x1000) return this.chrROM[(this.mmc1Chr0 & 0x1E) * 0x1000 + addr];
      return this.chrROM[(this.mmc1Chr1 & 0x1F) * 0x1000 + (addr - 0x1000)];
    }
    return this.chrROM[addr & 0x1FFF];
  }

  writeCHR(addr, val) {
    if (this.chrRAM) this.chrROM[addr & 0x1FFF] = val;
  }

  mirrorVRAM(addr) {
    addr &= 0x3FFF;
    if (addr >= 0x3F00) return addr;
    const nt = ((addr - 0x2000) >> 10) & 3;
    let mapped;
    if (this.mirroring === 'horizontal') mapped = nt >= 2 ? 1 : 0;
    else if (this.mirroring === 'vertical') mapped = nt & 1;
    else mapped = 0;
    return 0x2000 + mapped * 0x400 + (addr & 0x3FF);
  }
}
