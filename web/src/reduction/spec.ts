/**
 * JSON equivalent of the Java reduction XML (see examples/*\/*.xml).
 * Paths of "file" inputs are relative to the reduction's base directory.
 */
export type InputSpec = { file: string } | { string: string } | { default: string };

export type GadgetType = 'wire' | 'turn' | 'crossover' | 'empty';

export interface GadgetSpec {
  input: InputSpec;
  type?: GadgetType;
  /** all = rotations and reflections, rotation = rotations only. */
  symmetries?: 'all' | 'rotation';
}

export interface ImagesSpec {
  sizeX: number;
  sizeY: number;
  /** Map from cell string to image path. */
  images: Record<string, InputSpec>;
}

export interface ReductionSpec {
  name: string;
  /** Directory (relative to the examples root) that file inputs are resolved against. */
  base: string;
  formula: string;
  gadgets: GadgetSpec[];
  configs: InputSpec[];
  images?: ImagesSpec;
  /** Precomputed layouts (cell configuration files) that can be aligned instead of planarizing. */
  layouts?: string[];
}
