/**
 * controller.js — NES Joypad (serial shift register)
 *
 * Emulates the NES standard controller. The console writes to $4016
 * to set/clear the strobe bit. While strobe is high, the shift register
 * continuously reloads from the button state. When strobe goes low,
 * each read from $4016/$4017 shifts out one button bit (LSB first):
 *
 *   Read 1 → A       (bit 0)
 *   Read 2 → B       (bit 1)
 *   Read 3 → Select  (bit 2)
 *   Read 4 → Start   (bit 3)
 *   Read 5 → Up      (bit 4)
 *   Read 6 → Down    (bit 5)
 *   Read 7 → Left    (bit 6)
 *   Read 8 → Right   (bit 7)
 *
 * After all 8 bits are read, subsequent reads return 1 (official controller).
 */
export class Controller {
  constructor() {
    /** @type {number[]} Button state bitmask for player 1 & 2 */
    this.buttons = [0, 0];

    /** @type {number[]} Shift registers for serial readout */
    this.shift = [0, 0];

    /** @type {number} Strobe latch (1 = continuously reload shift register) */
    this.strobe = 0;
  }

  /**
   * Write to $4016 — controls the strobe latch.
   * When strobe transitions from 1→0, the shift register freezes
   * and the game can start reading buttons serially.
   */
  write(v) {
    this.strobe = v & 1;
    if (this.strobe) {
      this.shift[0] = this.buttons[0];
      this.shift[1] = this.buttons[1];
    }
  }

  /**
   * Read from $4016 (port=0) or $4017 (port=1).
   * Returns the current button bit and shifts the register right.
   */
  read(port) {
    if (this.strobe) {
      this.shift[0] = this.buttons[0];
      this.shift[1] = this.buttons[1];
      return this.buttons[port] & 1;
    }
    const v = this.shift[port] & 1;
    this.shift[port] = (this.shift[port] >> 1) | 0x80;
    return v;
  }

  /**
   * Set or clear a button.
   * @param {number} port  0 = player 1, 1 = player 2
   * @param {number} bit   Button index (A=0, B=1, Sel=2, Start=3, U=4, D=5, L=6, R=7)
   * @param {number} val   1 = pressed, 0 = released
   */
  setButton(port, bit, val) {
    if (val) this.buttons[port] |= (1 << bit);
    else this.buttons[port] &= ~(1 << bit);
    if (this.strobe) this.shift[port] = this.buttons[port];
  }
}
