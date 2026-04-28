// cpu.js - MOS 6502 CPU
import { hex16 } from './constants.js';
import { log } from './ui.js';

export
class CPU6502 {
  constructor(bus) {
    this.bus = bus;
    this.A = 0; this.X = 0; this.Y = 0;
    this.PC = 0; this.SP = 0xFD;
    this.C=0;this.Z=0;this.I=1;this.D=0;this.B=1;this.V=0;this.N=0;
    this.cycles = 0;
    this.stallCycles = 0;
  }
  reset() {
    this.PC = this.bus.read16(0xFFFC);
    this.SP = 0xFD; this.I = 1;
    this.cycles = 7;
    log(`Reset vector: $${hex16(this.PC)}`, 'ok');
  }
  nmi() {
    this.push16(this.PC);
    this.push(this.getP() & ~0x10);
    this.I = 1;
    this.PC = this.bus.read16(0xFFFA);
    this.cycles += 7;
  }
  irq() {
    if (this.I) return;
    this.push16(this.PC);
    this.push(this.getP() & ~0x10);
    this.I = 1;
    this.PC = this.bus.read16(0xFFFE);
    this.cycles += 7;
  }
  getP() { return (this.N<<7)|(this.V<<6)|0x20|(this.B<<4)|(this.D<<3)|(this.I<<2)|(this.Z<<1)|this.C; }
  setP(v) { this.N=(v>>7)&1;this.V=(v>>6)&1;this.B=(v>>4)&1;this.D=(v>>3)&1;this.I=(v>>2)&1;this.Z=(v>>1)&1;this.C=v&1; }
  flagsStr() { return `${this.N?'N':'n'}${this.V?'V':'v'}-${this.B?'B':'b'}${this.D?'D':'d'}${this.I?'I':'i'}${this.Z?'Z':'z'}${this.C?'C':'c'}`; }
  push(v) { this.bus.write(0x100 + this.SP, v & 0xFF); this.SP = (this.SP - 1) & 0xFF; }
  pop() { this.SP = (this.SP + 1) & 0xFF; return this.bus.read(0x100 + this.SP); }
  push16(v) { this.push((v >> 8) & 0xFF); this.push(v & 0xFF); }
  pop16() { const lo = this.pop(); return lo | (this.pop() << 8); }
  setZN(v) { this.Z = v === 0 ? 1 : 0; this.N = (v >> 7) & 1; return v; }
  rd(a) { return this.bus.read(a); }
  wr(a,v) { this.bus.write(a,v); }

  step() {
    if (this.stallCycles > 0) { this.stallCycles--; return 1; }
    if (this.bus.ppu.nmi) { this.bus.ppu.nmi = false; this.nmi(); }
    const op = this.rd(this.PC++); this.PC &= 0xFFFF;
    return this.execute(op);
  }

  addr_imm()  { return this.PC++; }
  addr_zp()   { return this.rd(this.PC++); }
  addr_zpx()  { return (this.rd(this.PC++) + this.X) & 0xFF; }
  addr_zpy()  { return (this.rd(this.PC++) + this.Y) & 0xFF; }
  addr_abs()  { const a = this.bus.read16(this.PC); this.PC += 2; return a; }
  addr_abx(ec){ const b=this.bus.read16(this.PC);this.PC+=2;const a=(b+this.X)&0xFFFF;if(ec&&(a&0xFF00)!==(b&0xFF00))this.cycles++;return a; }
  addr_aby(ec){ const b=this.bus.read16(this.PC);this.PC+=2;const a=(b+this.Y)&0xFFFF;if(ec&&(a&0xFF00)!==(b&0xFF00))this.cycles++;return a; }
  addr_idx()  { const z=(this.rd(this.PC++)+this.X)&0xFF; return this.rd(z)|(this.rd((z+1)&0xFF)<<8); }
  addr_idy(ec){ const z=this.rd(this.PC++);const b=this.rd(z)|(this.rd((z+1)&0xFF)<<8);const a=(b+this.Y)&0xFFFF;if(ec&&(a&0xFF00)!==(b&0xFF00))this.cycles++;return a; }

  branch(cond) {
    const off = this.rd(this.PC++); this.cycles++;
    if (!cond) return;
    const rel = off < 0x80 ? off : off - 256;
    const newPC = (this.PC + rel) & 0xFFFF;
    if ((newPC & 0xFF00) !== (this.PC & 0xFF00)) this.cycles++;
    this.PC = newPC; this.cycles++;
  }

  execute(op) {
    let cyc = 2;
    switch (op) {
      // LDA
      case 0xA9:{const a=this.addr_imm();this.A=this.setZN(this.rd(a));cyc=2;}break;
      case 0xA5:{const a=this.addr_zp();this.A=this.setZN(this.rd(a));cyc=3;}break;
      case 0xB5:{const a=this.addr_zpx();this.A=this.setZN(this.rd(a));cyc=4;}break;
      case 0xAD:{const a=this.addr_abs();this.A=this.setZN(this.rd(a));cyc=4;}break;
      case 0xBD:{const a=this.addr_abx(true);this.A=this.setZN(this.rd(a));cyc=4;}break;
      case 0xB9:{const a=this.addr_aby(true);this.A=this.setZN(this.rd(a));cyc=4;}break;
      case 0xA1:{const a=this.addr_idx();this.A=this.setZN(this.rd(a));cyc=6;}break;
      case 0xB1:{const a=this.addr_idy(true);this.A=this.setZN(this.rd(a));cyc=5;}break;
      // LDX
      case 0xA2:{const a=this.addr_imm();this.X=this.setZN(this.rd(a));cyc=2;}break;
      case 0xA6:{const a=this.addr_zp();this.X=this.setZN(this.rd(a));cyc=3;}break;
      case 0xB6:{const a=this.addr_zpy();this.X=this.setZN(this.rd(a));cyc=4;}break;
      case 0xAE:{const a=this.addr_abs();this.X=this.setZN(this.rd(a));cyc=4;}break;
      case 0xBE:{const a=this.addr_aby(true);this.X=this.setZN(this.rd(a));cyc=4;}break;
      // LDY
      case 0xA0:{const a=this.addr_imm();this.Y=this.setZN(this.rd(a));cyc=2;}break;
      case 0xA4:{const a=this.addr_zp();this.Y=this.setZN(this.rd(a));cyc=3;}break;
      case 0xB4:{const a=this.addr_zpx();this.Y=this.setZN(this.rd(a));cyc=4;}break;
      case 0xAC:{const a=this.addr_abs();this.Y=this.setZN(this.rd(a));cyc=4;}break;
      case 0xBC:{const a=this.addr_abx(true);this.Y=this.setZN(this.rd(a));cyc=4;}break;
      // STA
      case 0x85:{this.wr(this.addr_zp(),this.A);cyc=3;}break;
      case 0x95:{this.wr(this.addr_zpx(),this.A);cyc=4;}break;
      case 0x8D:{this.wr(this.addr_abs(),this.A);cyc=4;}break;
      case 0x9D:{this.wr(this.addr_abx(false),this.A);cyc=5;}break;
      case 0x99:{this.wr(this.addr_aby(false),this.A);cyc=5;}break;
      case 0x81:{this.wr(this.addr_idx(),this.A);cyc=6;}break;
      case 0x91:{this.wr(this.addr_idy(false),this.A);cyc=6;}break;
      // STX / STY
      case 0x86:{this.wr(this.addr_zp(),this.X);cyc=3;}break;
      case 0x96:{this.wr(this.addr_zpy(),this.X);cyc=4;}break;
      case 0x8E:{this.wr(this.addr_abs(),this.X);cyc=4;}break;
      case 0x84:{this.wr(this.addr_zp(),this.Y);cyc=3;}break;
      case 0x94:{this.wr(this.addr_zpx(),this.Y);cyc=4;}break;
      case 0x8C:{this.wr(this.addr_abs(),this.Y);cyc=4;}break;
      // Transfers
      case 0xAA:{this.X=this.setZN(this.A);cyc=2;}break;
      case 0xA8:{this.Y=this.setZN(this.A);cyc=2;}break;
      case 0xBA:{this.X=this.setZN(this.SP);cyc=2;}break;
      case 0x8A:{this.A=this.setZN(this.X);cyc=2;}break;
      case 0x9A:{this.SP=this.X;cyc=2;}break;
      case 0x98:{this.A=this.setZN(this.Y);cyc=2;}break;
      // Stack
      case 0x48:{this.push(this.A);cyc=3;}break;
      case 0x08:{this.push(this.getP()|0x10);cyc=3;}break;
      case 0x68:{this.A=this.setZN(this.pop());cyc=4;}break;
      case 0x28:{this.setP(this.pop());cyc=4;}break;
      // ADC
      case 0x69:{const v=this.rd(this.addr_imm());const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=2;}break;
      case 0x65:{const v=this.rd(this.addr_zp());const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=3;}break;
      case 0x75:{const v=this.rd(this.addr_zpx());const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0x6D:{const v=this.rd(this.addr_abs());const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0x7D:{const v=this.rd(this.addr_abx(true));const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0x79:{const v=this.rd(this.addr_aby(true));const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0x61:{const v=this.rd(this.addr_idx());const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=6;}break;
      case 0x71:{const v=this.rd(this.addr_idy(true));const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=5;}break;
      // SBC
      case 0xE9:{const v=this.rd(this.addr_imm())^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=2;}break;
      case 0xE5:{const v=this.rd(this.addr_zp())^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=3;}break;
      case 0xF5:{const v=this.rd(this.addr_zpx())^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0xED:{const v=this.rd(this.addr_abs())^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0xFD:{const v=this.rd(this.addr_abx(true))^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0xF9:{const v=this.rd(this.addr_aby(true))^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=4;}break;
      case 0xE1:{const v=this.rd(this.addr_idx())^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=6;}break;
      case 0xF1:{const v=this.rd(this.addr_idy(true))^0xFF;const r=this.A+v+this.C;this.V=((~(this.A^v)&(this.A^r))>>7)&1;this.C=r>255?1:0;this.A=this.setZN(r&0xFF);cyc=5;}break;
      // AND
      case 0x29:{this.A=this.setZN(this.A&this.rd(this.addr_imm()));cyc=2;}break;
      case 0x25:{this.A=this.setZN(this.A&this.rd(this.addr_zp()));cyc=3;}break;
      case 0x35:{this.A=this.setZN(this.A&this.rd(this.addr_zpx()));cyc=4;}break;
      case 0x2D:{this.A=this.setZN(this.A&this.rd(this.addr_abs()));cyc=4;}break;
      case 0x3D:{this.A=this.setZN(this.A&this.rd(this.addr_abx(true)));cyc=4;}break;
      case 0x39:{this.A=this.setZN(this.A&this.rd(this.addr_aby(true)));cyc=4;}break;
      case 0x21:{this.A=this.setZN(this.A&this.rd(this.addr_idx()));cyc=6;}break;
      case 0x31:{this.A=this.setZN(this.A&this.rd(this.addr_idy(true)));cyc=5;}break;
      // ORA
      case 0x09:{this.A=this.setZN(this.A|this.rd(this.addr_imm()));cyc=2;}break;
      case 0x05:{this.A=this.setZN(this.A|this.rd(this.addr_zp()));cyc=3;}break;
      case 0x15:{this.A=this.setZN(this.A|this.rd(this.addr_zpx()));cyc=4;}break;
      case 0x0D:{this.A=this.setZN(this.A|this.rd(this.addr_abs()));cyc=4;}break;
      case 0x1D:{this.A=this.setZN(this.A|this.rd(this.addr_abx(true)));cyc=4;}break;
      case 0x19:{this.A=this.setZN(this.A|this.rd(this.addr_aby(true)));cyc=4;}break;
      case 0x01:{this.A=this.setZN(this.A|this.rd(this.addr_idx()));cyc=6;}break;
      case 0x11:{this.A=this.setZN(this.A|this.rd(this.addr_idy(true)));cyc=5;}break;
      // EOR
      case 0x49:{this.A=this.setZN(this.A^this.rd(this.addr_imm()));cyc=2;}break;
      case 0x45:{this.A=this.setZN(this.A^this.rd(this.addr_zp()));cyc=3;}break;
      case 0x55:{this.A=this.setZN(this.A^this.rd(this.addr_zpx()));cyc=4;}break;
      case 0x4D:{this.A=this.setZN(this.A^this.rd(this.addr_abs()));cyc=4;}break;
      case 0x5D:{this.A=this.setZN(this.A^this.rd(this.addr_abx(true)));cyc=4;}break;
      case 0x59:{this.A=this.setZN(this.A^this.rd(this.addr_aby(true)));cyc=4;}break;
      case 0x41:{this.A=this.setZN(this.A^this.rd(this.addr_idx()));cyc=6;}break;
      case 0x51:{this.A=this.setZN(this.A^this.rd(this.addr_idy(true)));cyc=5;}break;
      // CMP
      case 0xC9:{const v=this.rd(this.addr_imm());this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=2;}break;
      case 0xC5:{const v=this.rd(this.addr_zp());this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=3;}break;
      case 0xD5:{const v=this.rd(this.addr_zpx());this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=4;}break;
      case 0xCD:{const v=this.rd(this.addr_abs());this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=4;}break;
      case 0xDD:{const v=this.rd(this.addr_abx(true));this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=4;}break;
      case 0xD9:{const v=this.rd(this.addr_aby(true));this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=4;}break;
      case 0xC1:{const v=this.rd(this.addr_idx());this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=6;}break;
      case 0xD1:{const v=this.rd(this.addr_idy(true));this.C=this.A>=v?1:0;this.setZN((this.A-v)&0xFF);cyc=5;}break;
      // CPX / CPY
      case 0xE0:{const v=this.rd(this.addr_imm());this.C=this.X>=v?1:0;this.setZN((this.X-v)&0xFF);cyc=2;}break;
      case 0xE4:{const v=this.rd(this.addr_zp());this.C=this.X>=v?1:0;this.setZN((this.X-v)&0xFF);cyc=3;}break;
      case 0xEC:{const v=this.rd(this.addr_abs());this.C=this.X>=v?1:0;this.setZN((this.X-v)&0xFF);cyc=4;}break;
      case 0xC0:{const v=this.rd(this.addr_imm());this.C=this.Y>=v?1:0;this.setZN((this.Y-v)&0xFF);cyc=2;}break;
      case 0xC4:{const v=this.rd(this.addr_zp());this.C=this.Y>=v?1:0;this.setZN((this.Y-v)&0xFF);cyc=3;}break;
      case 0xCC:{const v=this.rd(this.addr_abs());this.C=this.Y>=v?1:0;this.setZN((this.Y-v)&0xFF);cyc=4;}break;
      // INC / DEC
      case 0xE8:{this.X=this.setZN((this.X+1)&0xFF);cyc=2;}break;
      case 0xC8:{this.Y=this.setZN((this.Y+1)&0xFF);cyc=2;}break;
      case 0xCA:{this.X=this.setZN((this.X-1)&0xFF);cyc=2;}break;
      case 0x88:{this.Y=this.setZN((this.Y-1)&0xFF);cyc=2;}break;
      case 0xE6:{const a=this.addr_zp();this.wr(a,this.setZN((this.rd(a)+1)&0xFF));cyc=5;}break;
      case 0xF6:{const a=this.addr_zpx();this.wr(a,this.setZN((this.rd(a)+1)&0xFF));cyc=6;}break;
      case 0xEE:{const a=this.addr_abs();this.wr(a,this.setZN((this.rd(a)+1)&0xFF));cyc=6;}break;
      case 0xFE:{const a=this.addr_abx(false);this.wr(a,this.setZN((this.rd(a)+1)&0xFF));cyc=7;}break;
      case 0xC6:{const a=this.addr_zp();this.wr(a,this.setZN((this.rd(a)-1)&0xFF));cyc=5;}break;
      case 0xD6:{const a=this.addr_zpx();this.wr(a,this.setZN((this.rd(a)-1)&0xFF));cyc=6;}break;
      case 0xCE:{const a=this.addr_abs();this.wr(a,this.setZN((this.rd(a)-1)&0xFF));cyc=6;}break;
      case 0xDE:{const a=this.addr_abx(false);this.wr(a,this.setZN((this.rd(a)-1)&0xFF));cyc=7;}break;
      // Shifts
      case 0x0A:{this.C=(this.A>>7)&1;this.A=this.setZN((this.A<<1)&0xFF);cyc=2;}break;
      case 0x06:{const a=this.addr_zp();const v=this.rd(a);this.C=(v>>7)&1;this.wr(a,this.setZN((v<<1)&0xFF));cyc=5;}break;
      case 0x16:{const a=this.addr_zpx();const v=this.rd(a);this.C=(v>>7)&1;this.wr(a,this.setZN((v<<1)&0xFF));cyc=6;}break;
      case 0x0E:{const a=this.addr_abs();const v=this.rd(a);this.C=(v>>7)&1;this.wr(a,this.setZN((v<<1)&0xFF));cyc=6;}break;
      case 0x1E:{const a=this.addr_abx(false);const v=this.rd(a);this.C=(v>>7)&1;this.wr(a,this.setZN((v<<1)&0xFF));cyc=7;}break;
      case 0x4A:{this.C=this.A&1;this.A=this.setZN(this.A>>1);cyc=2;}break;
      case 0x46:{const a=this.addr_zp();const v=this.rd(a);this.C=v&1;this.wr(a,this.setZN(v>>1));cyc=5;}break;
      case 0x56:{const a=this.addr_zpx();const v=this.rd(a);this.C=v&1;this.wr(a,this.setZN(v>>1));cyc=6;}break;
      case 0x4E:{const a=this.addr_abs();const v=this.rd(a);this.C=v&1;this.wr(a,this.setZN(v>>1));cyc=6;}break;
      case 0x5E:{const a=this.addr_abx(false);const v=this.rd(a);this.C=v&1;this.wr(a,this.setZN(v>>1));cyc=7;}break;
      case 0x2A:{const c=this.C;this.C=(this.A>>7)&1;this.A=this.setZN(((this.A<<1)|c)&0xFF);cyc=2;}break;
      case 0x26:{const a=this.addr_zp();const v=this.rd(a);const c=this.C;this.C=(v>>7)&1;this.wr(a,this.setZN(((v<<1)|c)&0xFF));cyc=5;}break;
      case 0x36:{const a=this.addr_zpx();const v=this.rd(a);const c=this.C;this.C=(v>>7)&1;this.wr(a,this.setZN(((v<<1)|c)&0xFF));cyc=6;}break;
      case 0x2E:{const a=this.addr_abs();const v=this.rd(a);const c=this.C;this.C=(v>>7)&1;this.wr(a,this.setZN(((v<<1)|c)&0xFF));cyc=6;}break;
      case 0x3E:{const a=this.addr_abx(false);const v=this.rd(a);const c=this.C;this.C=(v>>7)&1;this.wr(a,this.setZN(((v<<1)|c)&0xFF));cyc=7;}break;
      case 0x6A:{const c=this.C;this.C=this.A&1;this.A=this.setZN((this.A>>1)|(c<<7));cyc=2;}break;
      case 0x66:{const a=this.addr_zp();const v=this.rd(a);const c=this.C;this.C=v&1;this.wr(a,this.setZN((v>>1)|(c<<7)));cyc=5;}break;
      case 0x76:{const a=this.addr_zpx();const v=this.rd(a);const c=this.C;this.C=v&1;this.wr(a,this.setZN((v>>1)|(c<<7)));cyc=6;}break;
      case 0x6E:{const a=this.addr_abs();const v=this.rd(a);const c=this.C;this.C=v&1;this.wr(a,this.setZN((v>>1)|(c<<7)));cyc=6;}break;
      case 0x7E:{const a=this.addr_abx(false);const v=this.rd(a);const c=this.C;this.C=v&1;this.wr(a,this.setZN((v>>1)|(c<<7)));cyc=7;}break;
      // BIT
      case 0x24:{const v=this.rd(this.addr_zp());this.Z=(this.A&v)?0:1;this.N=(v>>7)&1;this.V=(v>>6)&1;cyc=3;}break;
      case 0x2C:{const v=this.rd(this.addr_abs());this.Z=(this.A&v)?0:1;this.N=(v>>7)&1;this.V=(v>>6)&1;cyc=4;}break;
      // Branches
      case 0x90:this.branch(!this.C);cyc=2;break;
      case 0xB0:this.branch(!!this.C);cyc=2;break;
      case 0xF0:this.branch(!!this.Z);cyc=2;break;
      case 0xD0:this.branch(!this.Z);cyc=2;break;
      case 0x30:this.branch(!!this.N);cyc=2;break;
      case 0x10:this.branch(!this.N);cyc=2;break;
      case 0x70:this.branch(!!this.V);cyc=2;break;
      case 0x50:this.branch(!this.V);cyc=2;break;
      // JMP / JSR / RTS / RTI
      case 0x4C:{this.PC=this.addr_abs();cyc=3;}break;
      case 0x6C:{const ia=this.addr_abs();const lo=this.rd(ia);const hi=this.rd((ia&0xFF00)|((ia+1)&0xFF));this.PC=lo|(hi<<8);cyc=5;}break;
      case 0x20:{const a=this.addr_abs();this.push16(this.PC-1);this.PC=a;cyc=6;}break;
      case 0x60:{this.PC=(this.pop16()+1)&0xFFFF;cyc=6;}break;
      case 0x40:{this.setP(this.pop());this.PC=this.pop16();this.I=0;cyc=6;}break;
      // Flags
      case 0x18:{this.C=0;cyc=2;}break;
      case 0x38:{this.C=1;cyc=2;}break;
      case 0x58:{this.I=0;cyc=2;}break;
      case 0x78:{this.I=1;cyc=2;}break;
      case 0xD8:{this.D=0;cyc=2;}break;
      case 0xF8:{this.D=1;cyc=2;}break;
      case 0xB8:{this.V=0;cyc=2;}break;
      // NOP
      case 0xEA:case 0x1A:case 0x3A:case 0x5A:case 0x7A:case 0xDA:case 0xFA:{cyc=2;}break;
      // BRK
      case 0x00:{this.push16(this.PC+1);this.push(this.getP()|0x10);this.I=1;this.PC=this.bus.read16(0xFFFE);cyc=7;}break;
      // Undocumented / extras
      case 0x04:case 0x44:case 0x64:{this.addr_zp();cyc=3;}break;
      case 0x0C:{this.addr_abs();cyc=4;}break;
      case 0x14:case 0x34:case 0x54:case 0x74:case 0xD4:case 0xF4:{this.addr_zpx();cyc=4;}break;
      case 0x1C:case 0x3C:case 0x5C:case 0x7C:case 0xDC:case 0xFC:{this.addr_abx(true);cyc=4;}break;
      default: cyc=2; break;
    }
    this.cycles += cyc;
    return cyc;
  }
}
