/**
 * ui.js — DOM wiring, logging, input handling, debug display
 */
import { hex8, hex16 } from './constants.js';

// ─── Log ─────────────────────────────────────────────────────────────────────
export function log(msg, cls = 'info') {
  const el = document.getElementById('log');
  const line = document.createElement('div');
  line.className = cls;
  line.textContent = '> ' + msg;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
  if (el.children.length > 100) el.removeChild(el.firstChild);
}

// ─── Status & Debug ──────────────────────────────────────────────────────────
export function setStatus(text, ok) {
  document.getElementById('status-text').textContent = text;
  const led = document.getElementById('power-led');
  led.className = 'led' + (ok === true ? ' on' : ok === false ? ' err' : '');
}

export function setButtons(loaded) {
  document.getElementById('btn-run').disabled = !loaded;
  document.getElementById('btn-pause').disabled = !loaded;
  document.getElementById('btn-reset').disabled = !loaded;
}

export function updateDebug(cpu, ppu) {
  document.getElementById('d-pc').textContent = '$' + hex16(cpu.PC);
  document.getElementById('d-a').textContent = '$' + hex8(cpu.A);
  document.getElementById('d-x').textContent = '$' + hex8(cpu.X);
  document.getElementById('d-y').textContent = '$' + hex8(cpu.Y);
  document.getElementById('d-sp').textContent = '$' + hex8(cpu.SP);
  document.getElementById('d-flags').textContent = cpu.flagsStr();
  document.getElementById('d-frame').textContent = ppu.frame;
  document.getElementById('d-scanline').textContent = ppu.scanline;
}

// ─── ROM Loading ─────────────────────────────────────────────────────────────
export function initROMLoader(onLoad) {
  const dropZone = document.getElementById('rom-drop');
  const romInput = document.getElementById('rom-input');

  dropZone.onclick = () => romInput.click();

  romInput.onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => onLoad(ev.target.result, f.name);
    r.readAsArrayBuffer(f);
  };

  dropZone.ondragover = e => { e.preventDefault(); dropZone.classList.add('drag-over'); };
  dropZone.ondragleave = () => dropZone.classList.remove('drag-over');
  dropZone.ondrop = e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const f = e.dataTransfer.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => onLoad(ev.target.result, f.name);
    r.readAsArrayBuffer(f);
  };
}

// ─── Keyboard Input ──────────────────────────────────────────────────────────
// NES button bit order: A=0 B=1 Sel=2 Start=3 Up=4 Dn=5 Left=6 Right=7
const KEY_MAP = {
  'KeyZ': [0, 0], 'KeyX': [0, 1],
  'ShiftLeft': [0, 2], 'ShiftRight': [0, 2],
  'Enter': [0, 3],
  'ArrowUp': [0, 4], 'ArrowDown': [0, 5],
  'ArrowLeft': [0, 6], 'ArrowRight': [0, 7],
};

export function initKeyboard(getNES) {
  document.addEventListener('keydown', e => {
    const nes = getNES();
    if (!nes) return;
    const m = KEY_MAP[e.code];
    if (m) { e.preventDefault(); nes.ctrl.setButton(m[0], m[1], 1); }
  });
  document.addEventListener('keyup', e => {
    const nes = getNES();
    if (!nes) return;
    const m = KEY_MAP[e.code];
    if (m) { e.preventDefault(); nes.ctrl.setButton(m[0], m[1], 0); }
  });
}

// ─── On-Screen Buttons (mouse + touch) ───────────────────────────────────────
const BTN_MAP = {
  'd-up': [0, 4], 'd-down': [0, 5], 'd-left': [0, 6], 'd-right': [0, 7],
  'btn-a': [0, 0], 'btn-b': [0, 1], 'btn-select': [0, 2], 'btn-start': [0, 3]
};

export function initTouchButtons(getNES) {
  Object.entries(BTN_MAP).forEach(([id, [port, bit]]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const press = () => { const nes = getNES(); if (nes) nes.ctrl.setButton(port, bit, 1); };
    const release = () => { const nes = getNES(); if (nes) nes.ctrl.setButton(port, bit, 0); };
    el.addEventListener('mousedown', press);
    el.addEventListener('mouseup', release);
    el.addEventListener('mouseleave', release);
    el.addEventListener('touchstart', e => { e.preventDefault(); press(); }, { passive: false });
    el.addEventListener('touchend', e => { e.preventDefault(); release(); }, { passive: false });
  });
}
