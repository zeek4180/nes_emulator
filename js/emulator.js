/**
 * emulator.js — Core emulation loop & NES system assembly
 */
import { CYCLES_PER_FRAME } from './constants.js';
import { Bus } from './bus.js';
import { Cartridge } from './cartridge.js';
import { PPU } from './ppu.js';
import { CPU6502 } from './cpu.js';
import { Controller } from './controller.js';
import { log, setStatus, setButtons, updateDebug } from './ui.js';

let nes = null;
let running = false;
let rafId = null;

/** Get current NES instance (used by input handlers) */
export function getNES() { return nes; }

/** Wire all NES components together from a loaded ROM */
function createNES(romData) {
  const cart = new Cartridge(new Uint8Array(romData));
  const bus = new Bus();
  const ppu = new PPU(cart, document.getElementById('screen'));
  const ctrl = new Controller();
  const cpu = new CPU6502(bus);
  bus.cpu = cpu; bus.ppu = ppu; bus.cart = cart; bus.ctrl = ctrl;
  cpu.reset();
  return { cpu, ppu, bus, cart, ctrl };
}

/** Execute one frame: 29781 CPU cycles, 3× PPU ticks per CPU cycle */
function runFrame() {
  if (!nes || !running) return;
  let cyc = 0;
  while (cyc < CYCLES_PER_FRAME) {
    const c = nes.cpu.step();
    cyc += c;
    for (let i = 0; i < c * 3; i++) nes.ppu.tick();
  }
  updateDebug(nes.cpu, nes.ppu);
  rafId = requestAnimationFrame(runFrame);
}

/** Load a ROM file, initialize the NES, and prepare to run */
export function loadROM(buffer, name) {
  try {
    if (rafId) cancelAnimationFrame(rafId);
    running = false;
    nes = createNES(buffer);
    document.getElementById('overlay').classList.add('hidden');
    document.getElementById('rom-name').style.display = 'block';
    document.getElementById('rom-name').textContent = name;
    setStatus('ROM loaded — press RUN', true);
    setButtons(true);
    log(`Loaded: ${name}`, 'ok');
    const mapper = nes.cart.mapper;
    log(`Mapper ${mapper} ${[0, 1, 2, 3].includes(mapper) ? '(supported)' : '(unknown)'}`, mapper <= 3 ? 'ok' : 'warn');
  } catch (e) {
    setStatus('Load failed', false);
    log(e.message, 'err');
  }
}

/** Wire the Run / Pause / Reset control buttons */
export function initControls() {
  document.getElementById('btn-run').onclick = () => {
    if (!nes) return;
    running = true; setStatus('Running', true);
    rafId = requestAnimationFrame(runFrame);
  };
  document.getElementById('btn-pause').onclick = () => {
    running = false; if (rafId) cancelAnimationFrame(rafId);
    setStatus('Paused', null);
  };
  document.getElementById('btn-reset').onclick = () => {
    if (!nes) return;
    running = false; if (rafId) cancelAnimationFrame(rafId);
    nes.cpu.reset(); nes.ppu.scanline = 0; nes.ppu.cycle = 0;
    log('Reset', 'ok');
    running = true; setStatus('Running', true);
    rafId = requestAnimationFrame(runFrame);
  };
}
