import type { GadgetConfiguration } from '../../types/configuration/gadgetConfiguration';
import type { Direction } from '../../types/direction';
import type { Side } from '../../types/side';

/** Shifts a bundle of parallel wires sideways. Thickness refers to the shifter, not the wires. */
export interface Shifter {
  /**
   * @param start the starting ports of the resulting configuration
   * @param end the ending ports of the resulting configuration
   * @param isInput whether the sides in start are inputs
   * @param thickness max length orthogonal to the wires on either end of the shifter
   */
  shift(start: readonly Side[], end: readonly Side[], isInput: readonly boolean[], thickness: number): GadgetConfiguration;
  canShift(dir: Direction, isInput: readonly boolean[]): boolean;
  /**
   * Minimum number of cells strictly between two adjacent wires on the same side.
   * Returns a list one shorter than isInput.
   */
  minSeparation(dir: Direction, isStart: boolean, isInput: readonly boolean[]): number[];
  /** Minimum thickness for which all sufficiently large shift lengths can be built. */
  minThickness(dir: Direction, isInput: readonly boolean[]): number;
  /** Minimum length L such that shifters of every length >= L can be built. May be 0. */
  minLength(dir: Direction, isInput: readonly boolean[], thickness: number): number;
}
