/**
 * ppu.js — NES 2C02 Picture Processing Unit
 *
 * Scanline-accurate renderer: background tiles, sprites, palette lookup.
 * Handles VRAM, OAM, register reads/writes ($2000–$2007), and DMA.
 */
import { NES_PALETTE, reverseByte } from './constants.js';

export class PPU {
  constructor(cart, screen) {
    this.cart = cart;
    this.ctx = screen.getContext('2d');
    this.imgData = this.ctx.createImageData(256, 240);
    this.pixels = new Uint32Array(this.imgData.data.buffer);
    this.vram = new Uint8Array(0x800);
    this.oam = new Uint8Array(256);
    this.palette = new Uint8Array(32);
    // Registers
    this.ctrl = 0; this.mask = 0; this.status = 0;
    this.oamAddr = 0;
    this.v = 0; this.t = 0; this.x = 0; this.w = 0;
    this.dataBuffer = 0;
    // Position
    this.scanline = 0; this.cycle = 0; this.frame = 0;
    this.nmi = false;
    // BG shift registers
    this.bgShiftLo = 0; this.bgShiftHi = 0;
    this.bgAttrShiftLo = 0; this.bgAttrShiftHi = 0;
    this.bgAttrLatchLo = 0; this.bgAttrLatchHi = 0;
    this.ntByte = 0; this.atByte = 0; this.bgLo = 0; this.bgHi = 0;
    // Sprite data
    this.spriteCount = 0;
    this.spritePat = new Uint8Array(8);
    this.spriteAttr = new Uint8Array(8);
    this.spriteX = new Uint8Array(8);
    this.sprite0Hit = false;
    this.sprite0InLine = false;
    this.sprite0Index = -1;
  }

  readVRAM(addr) {
    addr &= 0x3FFF;
    if (addr < 0x2000) return this.cart.readCHR(addr);
    if (addr < 0x3F00) return this.vram[this.cart.mirrorVRAM(addr) & 0x7FF];
    addr &= 0x1F;
    if (addr === 0x10 || addr === 0x14 || addr === 0x18 || addr === 0x1C) addr -= 0x10;
    return this.palette[addr];
  }

  writeVRAM(addr, val) {
    addr &= 0x3FFF;
    if (addr < 0x2000) { this.cart.writeCHR(addr, val); return; }
    if (addr < 0x3F00) { this.vram[this.cart.mirrorVRAM(addr) & 0x7FF] = val; return; }
    addr &= 0x1F;
    if (addr === 0x10 || addr === 0x14 || addr === 0x18 || addr === 0x1C) addr -= 0x10;
    this.palette[addr] = val;
  }

  readReg(reg) {
    if (reg === 2) {
      const s = (this.status & 0xE0) | (this.dataBuffer & 0x1F);
      this.status &= ~0x80; this.w = 0; return s;
    }
    if (reg === 4) return this.oam[this.oamAddr];
    if (reg === 7) {
      let v;
      if ((this.v & 0x3FFF) >= 0x3F00) { v = this.readVRAM(this.v); this.dataBuffer = this.readVRAM(this.v - 0x1000); }
      else { v = this.dataBuffer; this.dataBuffer = this.readVRAM(this.v); }
      this.v += (this.ctrl & 0x04) ? 32 : 1; return v & 0xFF;
    }
    return 0;
  }

  writeReg(reg, val) {
    if (reg === 0) {
      this.ctrl = val;
      this.t = (this.t & 0xF3FF) | ((val & 3) << 10);
    } else if (reg === 1) {
      this.mask = val;
    } else if (reg === 3) {
      this.oamAddr = val;
    } else if (reg === 4) {
      this.oam[this.oamAddr++] = val;
    } else if (reg === 5) {
      if (this.w === 0) { this.t = (this.t & 0xFFE0) | (val >> 3); this.x = val & 7; this.w = 1; }
      else { this.t = (this.t & 0x8FFF) | ((val & 7) << 12); this.t = (this.t & 0xFC1F) | ((val & 0xF8) << 2); this.w = 0; }
    } else if (reg === 6) {
      if (this.w === 0) { this.t = (this.t & 0x80FF) | ((val & 0x3F) << 8); this.w = 1; }
      else { this.t = (this.t & 0xFF00) | val; this.v = this.t; this.w = 0; }
    } else if (reg === 7) {
      this.writeVRAM(this.v, val);
      this.v += (this.ctrl & 0x04) ? 32 : 1;
    }
  }

  oamDMA(page, bus) {
    const base = page << 8;
    for (let i = 0; i < 256; i++) this.oam[(this.oamAddr + i) & 0xFF] = bus.read(base + i);
  }

  getColor(pal, pixel) {
    const idx = this.readVRAM(0x3F00 + (pal << 2) + pixel) & 0x3F;
    const rgb = NES_PALETTE[idx];
    return 0xFF000000 | ((rgb & 0xFF) << 16) | ((rgb & 0xFF00)) | ((rgb >> 16) & 0xFF);
  }

  tick() {
    const rendering = (this.mask & 0x18) !== 0;
    const visLine = this.scanline >= 0 && this.scanline < 240;
    const preLine = this.scanline === 261;
    const fetchLine = visLine || preLine;

    if (this.scanline === 241 && this.cycle === 1) {
      this.status |= 0x80;
      if (this.ctrl & 0x80) this.nmi = true;
    }
    if (preLine && this.cycle === 1) {
      this.status &= ~0xE0; this.sprite0Hit = false;
    }

    if (rendering) {
      if (visLine && this.cycle >= 1 && this.cycle <= 256) {
        this.renderPixel();
      }
      if (fetchLine && ((this.cycle >= 1 && this.cycle <= 256) || (this.cycle >= 321 && this.cycle <= 336))) {
        this.bgShiftLo <<= 1; this.bgShiftHi <<= 1;
        this.bgAttrShiftLo = ((this.bgAttrShiftLo << 1) | this.bgAttrLatchLo) & 0xFF;
        this.bgAttrShiftHi = ((this.bgAttrShiftHi << 1) | this.bgAttrLatchHi) & 0xFF;
        switch ((this.cycle - 1) & 7) {
          case 1: this.ntByte = this.readVRAM(0x2000 | (this.v & 0xFFF)); break;
          case 3: {
            const a = this.readVRAM(0x23C0 | (this.v & 0xC00) | ((this.v >> 4) & 0x38) | ((this.v >> 2) & 7));
            const shift = ((this.v >> 4) & 4) | (this.v & 2);
            this.atByte = ((a >> shift) & 3);
          } break;
          case 5: this.bgLo = this.cart.readCHR(((this.ctrl & 0x10) ? 0x1000 : 0) + this.ntByte * 16 + ((this.v >> 12) & 7)); break;
          case 7: this.bgHi = this.cart.readCHR(((this.ctrl & 0x10) ? 0x1000 : 0) + this.ntByte * 16 + ((this.v >> 12) & 7) + 8); break;
          case 0:
            this.bgShiftLo = (this.bgShiftLo & 0xFF00) | this.bgLo;
            this.bgShiftHi = (this.bgShiftHi & 0xFF00) | this.bgHi;
            this.bgAttrLatchLo = (this.atByte & 1);
            this.bgAttrLatchHi = (this.atByte >> 1) & 1;
            this.incrX(); break;
        }
      }
      if (fetchLine && this.cycle === 256) this.incrY();
      if (fetchLine && this.cycle === 257) this.copyX();
      if (preLine && this.cycle >= 280 && this.cycle <= 304) this.copyY();
      if (visLine && this.cycle === 257) this.evalSprites();
    }

    this.cycle++;
    if (this.cycle > 340) {
      this.cycle = 0; this.scanline++;
      if (this.scanline > 261) { this.scanline = 0; this.frame++; this.renderFrame(); }
    }
  }

  incrX() {
    if ((this.v & 0x1F) === 31) { this.v &= ~0x1F; this.v ^= 0x400; }
    else this.v++;
  }

  incrY() {
    if ((this.v & 0x7000) !== 0x7000) { this.v += 0x1000; return; }
    this.v &= ~0x7000;
    let y = (this.v & 0x3E0) >> 5;
    if (y === 29) { y = 0; this.v ^= 0x800; }
    else if (y === 31) y = 0;
    else y++;
    this.v = (this.v & ~0x3E0) | (y << 5);
  }

  copyX() { this.v = (this.v & ~0x041F) | (this.t & 0x041F); }
  copyY() { this.v = (this.v & ~0x7BE0) | (this.t & 0x7BE0); }

  evalSprites() {
    this.spriteCount = 0;
    this.sprite0InLine = false;
    this.sprite0Index = -1;
    const h = (this.ctrl & 0x20) ? 16 : 8;
    for (let i = 0; i < 64 && this.spriteCount < 8; i++) {
      const y = this.oam[i * 4];
      const row = this.scanline - y;
      if (row < 0 || row >= h) continue;
      const idx = this.spriteCount++;
      if (i === 0) { this.sprite0InLine = true; this.sprite0Index = idx; }
      const tile = this.oam[i * 4 + 1];
      const attr = this.oam[i * 4 + 2];
      const x = this.oam[i * 4 + 3];
      const flipV = !!(attr & 0x80); const flipH = !!(attr & 0x40);
      let r = flipV ? (h - 1 - row) : row;
      let patAddr;
      if (h === 8) patAddr = ((this.ctrl & 0x08) ? 0x1000 : 0) + tile * 16 + (r & 7);
      else {
        const half = r >= 8 ? 1 : 0;
        r &= 7;
        patAddr = ((tile & 1) * 0x1000) + ((tile & 0xFE) + half) * 16 + r;
      }
      let lo = this.cart.readCHR(patAddr);
      let hi = this.cart.readCHR(patAddr + 8);
      if (flipH) { lo = reverseByte(lo); hi = reverseByte(hi); }
      this.spritePat[idx] = lo | (hi << 8);
      this.spriteAttr[idx] = attr;
      this.spriteX[idx] = x;
    }
  }

  renderPixel() {
    const x = this.cycle - 1;
    const y = this.scanline;
    const bit = 15 - this.x;
    let bgPixel = 0, bgPal = 0;
    if (this.mask & 0x08) {
      bgPixel = ((this.bgShiftHi >> bit & 1) << 1) | (this.bgShiftLo >> bit & 1);
      bgPal = ((this.bgAttrShiftHi >> (7 - this.x) & 1) << 1) | (this.bgAttrShiftLo >> (7 - this.x) & 1);
    }
    let spPixel = 0, spPal = 0, spPriority = 0, isSprite0 = false;
    if (this.mask & 0x10) {
      for (let i = 0; i < this.spriteCount; i++) {
        const sx = x - this.spriteX[i];
        if (sx < 0 || sx > 7) continue;
        const bit2 = 7 - sx;
        const lo = (this.spritePat[i] >> bit2) & 1;
        const hi = (this.spritePat[i] >> (bit2 + 8)) & 1;
        spPixel = (hi << 1) | lo;
        if (spPixel === 0) continue;
        spPal = (this.spriteAttr[i] & 3) + 4;
        spPriority = (this.spriteAttr[i] >> 5) & 1;
        if (this.sprite0InLine && i === this.sprite0Index) isSprite0 = true;
        break;
      }
    }
    // Sprite 0 hit: set when both BG and sprite 0 pixels are non-transparent
    if (isSprite0 && bgPixel && spPixel && x < 255 && !this.sprite0Hit) {
      this.status |= 0x40;
      this.sprite0Hit = true;
    }
    let pal = 0, pixel = 0;
    if (!bgPixel && !spPixel) { pal = 0; pixel = 0; }
    else if (!bgPixel) { pal = spPal; pixel = spPixel; }
    else if (!spPixel) { pal = bgPal; pixel = bgPixel; }
    else {
      if (!spPriority) { pal = spPal; pixel = spPixel; }
      else { pal = bgPal; pixel = bgPixel; }
    }
    this.pixels[y * 256 + x] = this.getColor(pal, pixel);
  }

  renderFrame() {
    this.ctx.putImageData(this.imgData, 0, 0);
  }
}
