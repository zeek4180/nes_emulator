/**
 * main.js — Entry point
 *
 * Boots the NES emulator: wires ROM loading, keyboard/touch input,
 * and control buttons, then prints startup messages.
 */
import { log, initROMLoader, initKeyboard, initTouchButtons } from './ui.js';
import { loadROM, initControls, getNES } from './emulator.js';

// Wire everything up
initROMLoader(loadROM);
initControls();
initKeyboard(getNES);
initTouchButtons(getNES);

// Startup log
log('NES emulator ready', 'ok');
log('Mappers: 0 (NROM), 1 (MMC1), 2 (UxROM), 3 (CNROM)', 'info');
log('Load a .nes file to start', 'info');
