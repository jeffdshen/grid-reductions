import type { GadgetConfiguration } from '../../types/configuration/gadgetConfiguration';
import type { Direction } from '../../types/direction';
import type { Side } from '../../types/side';

/** Builds straight wires. Thickness is the max extent on either side of the wire's port, orthogonal to it. */
export interface Wirer {
  /**
   * @param input the input side of the wire (its direction is opposite the wire's direction)
   * @param length exact length in the direction of the wire
   * @param thickness max thickness on either side of the wire
   */
  wire(input: Side, length: number, thickness: number): GadgetConfiguration;
  canWire(dir: Direction): boolean;
  /** The minimum thickness for which all sufficiently large wire lengths can be built. */
  minThickness(dir: Direction): number;
  /** The minimum length L such that every length >= L can be built with the given thickness. */
  minLength(dir: Direction, thickness: number): number;
}
