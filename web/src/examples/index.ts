import type { ReductionSpec } from '../reduction/spec';
import akari from './akari.json';
import minesweeper from './minesweeper.json';

export const EXAMPLES: readonly ReductionSpec[] = [akari as ReductionSpec, minesweeper as ReductionSpec];
