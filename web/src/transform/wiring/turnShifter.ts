import { GadgetConfiguration } from '../../types/configuration/gadgetConfiguration';
import type { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { Location } from '../../types/location';
import type { Side } from '../../types/side';
import { checkArgument, checkState } from '../../utils/preconditions';
import { directionListKey, getTurnMap } from '../gadgetUtils';
import { countCellsInDir } from '../gridUtils';
import type { Shifter } from './shifter';
import type { Wirer } from './wirer';

function tryConnectWire(config: GadgetConfiguration, wire: GadgetConfiguration): void {
  checkState(config.canConnectConfig(new Location(0, 0), wire), 'Unexpected error: could not connect wire');
  config.connectConfig(new Location(0, 0), wire);
}

function tryConnectTurn(config: GadgetConfiguration, s: Side, turn: Gadget, isInput: boolean): number {
  if (isInput) {
    checkState(config.canConnectInputPort(s, turn, 0), 'Unexpected error: could not connect turn');
    return config.connectInputPort(s, turn, 0);
  }
  checkState(config.canConnectOutputPort(s, turn, 0), 'Unexpected error: could not connect turn');
  return config.connectOutputPort(s, turn, 0);
}

/**
 * Shifts wires sideways using a staircase of turns:
 * e.g. right -> up -> right -> down -> right, with the protrusion anticlockwise of the shift direction.
 */
export class TurnShifter implements Shifter {
  private readonly turns: Map<string, Gadget>;

  constructor(
    turns: Iterable<Gadget>,
    private readonly wirer: Wirer,
  ) {
    this.turns = getTurnMap(turns);
  }

  shift(start: readonly Side[], end: readonly Side[], isInput: readonly boolean[], _thickness: number): GadgetConfiguration {
    const config = new GadgetConfiguration();
    const n = start.length;
    checkArgument(n === end.length, 'start and end sizes must be the same.');
    checkArgument(n === isInput.length, 'start and isInput sizes must be the same');
    if (n === 0) return config;

    const dir = start[0].opposite().direction;
    const cw = dir.clockwise();
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    const minLengthDir = this.wirer.minLength(dir, this.wirer.minThickness(dir));
    const minLengthOpp = this.wirer.minLength(opp, this.wirer.minThickness(opp));

    // first layer
    let totalLength = 0;
    const endpoint: number[] = [];
    for (let i = 0; i < n; i++) {
      const ii = isInput[i];
      const s = start[i];
      totalLength = Math.max(totalLength, ii ? minLengthDir : minLengthOpp);
      tryConnectWire(config, this.getWire(s, ii, totalLength));
      const turn = ii ? this.getTurn(opp, acw) : this.getTurn(acw, opp);
      const left = Math.max(this.turnThickness(opp, acw, opp, ii), this.turnThickness(cw, dir, opp, ii));
      const right = Math.max(this.turnThickness(opp, acw, dir, ii), this.turnThickness(cw, dir, dir, ii));
      endpoint.push(tryConnectTurn(config, s.add(dir, totalLength).opposite(), turn, ii));
      totalLength += left + right + 1;
    }

    // last layer
    totalLength = 0;
    const startpoint: number[] = [];
    for (let i = 0; i < n; i++) {
      const ii = isInput[i];
      const s = end[i];
      totalLength = Math.max(totalLength, ii ? minLengthDir : minLengthOpp);
      tryConnectWire(config, this.getWire(s, !ii, totalLength));
      const turn = ii ? this.getTurn(acw, dir) : this.getTurn(dir, acw);
      const left = Math.max(this.turnThickness(opp, cw, opp, ii), this.turnThickness(acw, dir, opp, ii));
      const right = Math.max(this.turnThickness(opp, cw, dir, ii), this.turnThickness(acw, dir, dir, ii));
      startpoint.push(tryConnectTurn(config, s.add(opp, totalLength).opposite(), turn, !ii));
      totalLength += left + right + 1;
    }

    // middle layer
    let cur: Side | null = null;
    for (let i = n - 1; i >= 0; i--) {
      const ii = isInput[i];
      const first = ii ? config.getOutputSide(endpoint[i], 0) : config.getInputSide(endpoint[i], 0);
      const second = ii ? config.getInputSide(startpoint[i], 0) : config.getOutputSide(startpoint[i], 0);
      const firstTurnThickness = this.turnThickness(cw, dir, cw, ii);
      const secondTurnThickness = this.turnThickness(opp, cw, cw, ii);
      const minFirst = this.getPerpWireMinLength(dir, true, ii) + firstTurnThickness;
      const minSecond = this.getPerpWireMinLength(dir, false, ii) + secondTurnThickness;
      const firstReq = first.add(acw, minFirst);
      const secondReq = second.add(acw, minSecond);
      // max along acw (ties keep the earlier candidate)
      let best: Side = firstReq.dot(acw) >= secondReq.dot(acw) ? firstReq : secondReq;
      if (cur !== null) {
        cur = cur.add(acw, this.getWireMinThickness(dir, ii));
        if (cur.dot(acw) > best.dot(acw)) best = cur;
      }
      cur = best;

      const firstLength = cur.subtract(first.location).dot(acw) - firstTurnThickness;
      tryConnectWire(config, this.getPerpWire(dir, first.opposite(), true, ii, firstLength));
      const secondLength = cur.subtract(second.location).dot(acw) - secondTurnThickness;
      tryConnectWire(config, this.getPerpWire(dir, second.opposite(), false, ii, secondLength));

      const firstTurn = ii ? this.getTurn(cw, dir) : this.getTurn(dir, cw);
      const idFirst = tryConnectTurn(config, first.add(acw, firstLength), firstTurn, ii);
      const secondTurn = ii ? this.getTurn(opp, cw) : this.getTurn(cw, opp);
      const idSecond = tryConnectTurn(config, second.add(acw, secondLength), secondTurn, !ii);
      const midFirst = ii ? config.getOutputSide(idFirst, 0) : config.getInputSide(idFirst, 0);
      const midSecond = ii ? config.getInputSide(idSecond, 0) : config.getOutputSide(idSecond, 0);
      const midLength = midSecond.subtract(midFirst.opposite().location).dot(dir);
      tryConnectWire(config, this.getWire(midFirst.opposite(), ii, midLength));
      cur = cur.add(acw, 1 + Math.max(this.turnThickness(cw, dir, acw, ii), this.turnThickness(opp, cw, acw, ii)));
    }
    return config;
  }

  minThickness(dir: Direction, isInput: readonly boolean[]): number {
    const cw = dir.clockwise();
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    // non-protruding side
    const lastInput = isInput[isInput.length - 1];
    const cwSize = Math.max(this.turnThickness(opp, acw, cw, lastInput), this.turnThickness(acw, dir, cw, lastInput));
    // protruding side
    const isOutput = isInput.map((b) => !b);
    const minSepStart = this.minSeparation(dir, true, isInput);
    const minSepEnd = this.minSeparation(dir, false, isOutput);
    let totalSize = this.minProtrusion(dir, lastInput);
    for (let i = isInput.length - 2; i >= 0; i--) {
      const ii = isInput[i];
      const out = ii ? dir : opp;
      const maxTurnThickness = Math.max(this.turnThickness(cw, dir, acw, ii), this.turnThickness(opp, cw, acw, ii));
      const per = this.wirer.minThickness(out) + 1 + maxTurnThickness;
      const size = this.minProtrusion(dir, ii);
      totalSize = Math.max(size, totalSize + per - (Math.min(minSepStart[i], minSepEnd[i]) + 1));
    }
    return Math.max(totalSize, cwSize);
  }

  minLength(dir: Direction, isInput: readonly boolean[], _thickness: number): number {
    const cw = dir.clockwise();
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    const minLengthDir = this.wirer.minLength(dir, this.wirer.minThickness(dir));
    const minLengthOpp = this.wirer.minLength(opp, this.wirer.minThickness(opp));
    let totalLength = 0;
    const lengths: number[] = [];
    // first layer
    for (let i = 0; i < isInput.length; i++) {
      const ii = isInput[i];
      const left = Math.max(this.turnThickness(opp, acw, opp, ii), this.turnThickness(cw, dir, opp, ii));
      const right = Math.max(this.turnThickness(opp, acw, dir, ii), this.turnThickness(cw, dir, dir, ii));
      const layer = left + right + 1;
      const minLength = ii ? minLengthDir : minLengthOpp;
      totalLength = Math.max(totalLength + layer, minLength + layer);
      lengths.push(totalLength);
    }
    // middle layer
    for (let i = isInput.length - 1; i >= 0; i--) {
      const ii = isInput[i];
      const left = Math.max(this.turnThickness(opp, cw, opp, ii), this.turnThickness(acw, dir, opp, ii));
      const right = Math.max(this.turnThickness(opp, cw, dir, ii), this.turnThickness(acw, dir, dir, ii));
      const layer = left + right + 1;
      const minLength = ii ? minLengthDir : minLengthOpp;
      totalLength = Math.max(totalLength + layer, lengths[i] + minLength + layer);
      lengths[i] = totalLength;
    }
    // last wire
    for (let i = 0; i < isInput.length; i++) {
      const minLength = isInput[i] ? minLengthDir : minLengthOpp;
      totalLength = Math.max(totalLength, lengths[i] + minLength);
    }
    return totalLength;
  }

  canShift(dir: Direction, isInput: readonly boolean[]): boolean {
    if (isInput.some((b) => b) && !this.canShiftDir(dir)) return false;
    if (isInput.some((b) => !b) && !this.canShiftDir(dir.opposite())) return false;
    return true;
  }

  /** Whether it's possible to shift in this direction (from input to output). */
  private canShiftDir(dir: Direction): boolean {
    const cw = dir.clockwise();
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    return (
      this.wirer.canWire(dir) &&
      this.wirer.canWire(acw) &&
      this.wirer.canWire(cw) &&
      this.hasTurn(opp, acw) &&
      this.hasTurn(cw, dir) &&
      this.hasTurn(opp, cw) &&
      this.hasTurn(acw, dir)
    );
  }

  minSeparation(dir: Direction, isStart: boolean, isInput: readonly boolean[]): number[] {
    const cw = dir.clockwise();
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    const wireDir = this.wirer.canWire(dir) ? this.wirer.minThickness(dir) : 0;
    const wireOpp = this.wirer.canWire(opp) ? this.wirer.minThickness(opp) : 0;
    const result: number[] = [];
    for (let i = 0; i < isInput.length - 1; i++) {
      const first = isInput[i];
      const second = isInput[i + 1];
      const firstSep = isStart ? this.turnThickness(opp, acw, cw, first) : this.turnThickness(acw, dir, cw, first);
      const secondSep = isStart !== second ? wireOpp : wireDir;
      result.push(firstSep + secondSep);
    }
    return result;
  }

  getWireMinThickness(dir: Direction, isInput: boolean): number {
    return this.wirer.minThickness(isInput ? dir : dir.opposite());
  }

  private hasTurn(input: Direction, output: Direction): boolean {
    return this.turns.has(directionListKey([input, output]));
  }

  private getTurn(input: Direction, output: Direction): Gadget {
    const turn = this.turns.get(directionListKey([input, output]));
    if (turn === undefined) throw new Error(`Missing turn ${input} -> ${output}`);
    return turn;
  }

  /** Turn thickness in direction d. If inDir is false, the turn is reversed (input and output swapped). */
  private turnThickness(input: Direction, output: Direction, d: Direction, inDir: boolean): number {
    return inDir ? this.getTurnThickness(input, output, d) : this.getTurnThickness(output, input, d);
  }

  private getTurnThickness(input: Direction, output: Direction, d: Direction): number {
    const turn = this.getTurn(input, output);
    const i = turn.getInput(0);
    const o = turn.getOutput(0);
    return d.perpendicular(i.direction) ? countCellsInDir(turn, i.location, d) : countCellsInDir(turn, o.location, d);
  }

  /** Min thickness of a wire perpendicular to the shift direction, given turns on both ends. */
  private getPerpWireMinThicknessFor(dir: Direction, perp: Direction, isInput: boolean): number {
    const opp = dir.opposite();
    const inDir = isInput ? opp : dir;
    const out = isInput ? dir : opp;
    const left = Math.min(this.getTurnThickness(inDir, perp, opp), this.getTurnThickness(perp.opposite(), out, opp));
    const right = Math.min(this.getTurnThickness(inDir, perp, dir), this.getTurnThickness(perp.opposite(), out, dir));
    // a wire's left/right thickness may be uneven, so take the max with the wirer's min thickness
    return Math.max(this.wirer.minThickness(perp), Math.min(left, right));
  }

  private getPerpWireMinLengthFor(dir: Direction, perp: Direction, isInput: boolean): number {
    return this.wirer.minLength(perp, this.getPerpWireMinThicknessFor(dir, perp, isInput));
  }

  /** isFirst refers to the first or second leg of the shift. */
  private getPerp(dir: Direction, isFirst: boolean, isInput: boolean): Direction {
    let perp = dir.anticlockwise();
    if (!isFirst) perp = perp.opposite();
    if (!isInput) perp = perp.opposite();
    return perp;
  }

  private getPerpWireMinLength(dir: Direction, isFirst: boolean, isInput: boolean): number {
    return this.getPerpWireMinLengthFor(dir, this.getPerp(dir, isFirst, isInput), isInput);
  }

  /** A min-thickness wire of the given length with one given endpoint (input or output). */
  private getWire(start: Side, isInput: boolean, length: number): GadgetConfiguration {
    const dir = start.direction.opposite();
    if (isInput) return this.wirer.wire(start, length, this.wirer.minThickness(dir));
    return this.wirer.wire(start.add(dir, length).opposite(), length, this.wirer.minThickness(dir.opposite()));
  }

  private getPerpWire(dir: Direction, start: Side, isFirst: boolean, isInput: boolean, length: number): GadgetConfiguration {
    const perp = this.getPerp(dir, isFirst, isInput);
    const thickness = this.getPerpWireMinThicknessFor(dir, perp, isInput);
    if (start.direction !== perp) return this.wirer.wire(start, length, thickness);
    const end = start.add(start.direction.opposite(), length).opposite();
    return this.wirer.wire(end, length, thickness);
  }

  private minProtrusion(dir: Direction, isInput: boolean): number {
    const opp = dir.opposite();
    const acw = dir.anticlockwise();
    const cw = dir.clockwise();
    const inDir = isInput ? opp : dir;
    const out = isInput ? dir : opp;
    const acwLength = this.getPerpWireMinLengthFor(dir, acw, isInput);
    const cwLength = this.getPerpWireMinLengthFor(dir, cw, isInput);
    const initACW = this.getTurnThickness(inDir, acw, acw) + acwLength + this.getTurnThickness(cw, out, cw);
    const initCW = this.getTurnThickness(acw, out, acw) + cwLength + this.getTurnThickness(inDir, cw, cw);
    const wire = Math.max(initACW, initCW);
    return wire + Math.max(this.getTurnThickness(cw, out, cw), this.getTurnThickness(inDir, cw, cw)) + 1;
  }
}
