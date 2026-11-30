/**
 * JSON equivalent of the Java reduction XML (see examples/*\/*.xml).
 * Paths of "file" inputs are relative to the reduction's base directory.
 */
export type InputSpec = { file: string } | { string: string } | { default: string };

export type GadgetType = 'wire' | 'turn' | 'crossover' | 'empty';

export interface GadgetSpec {
  input: InputSpec;
  type?: GadgetType;
  /**
   * all = rotations and reflections, rotation = rotations only. For node gadgets each symmetry becomes a
   * variant named rN (rotated N degrees clockwise) or tN (transposed, then rotated); the planarizer
   * chooses among the variants of a gadget name.
   */
  symmetries?: 'all' | 'rotation';
  /**
   * Name for an alternative implementation of the same gadget name, e.g. "compact"; its variants are
   * then named compact/r0, compact/r90, ... Required when the same name appears in several entries.
   */
  variant?: string;
}

/**
 * How cell strings change when a gadget is rotated a quarter turn clockwise (rotate) or transposed
 * (transpose). Cells without an entry are unchanged, which is right for games whose cells have no
 * orientation (Akari, Minesweeper); games with e.g. arrow cells need a mapping.
 */
export interface CellTransformsSpec {
  rotate?: Record<string, string>;
  transpose?: Record<string, string>;
}

export interface ImagesSpec {
  sizeX: number;
  sizeY: number;
  /** Map from cell string to image path. */
  images: Record<string, InputSpec>;
}

export type PlayableGame = 'minesweeper' | 'akari';

export interface ReductionSpec {
  name: string;
  /** Directory (relative to the examples root) that file inputs are resolved against. */
  base: string;
  formula: string;
  gadgets: GadgetSpec[];
  configs: InputSpec[];
  cellTransforms?: CellTransformsSpec;
  images?: ImagesSpec;
  /** Precomputed layouts (cell configuration files) that can be aligned instead of planarizing. */
  layouts?: string[];
  /** Optional interactive puzzle mode supported by the web viewer. */
  playable?: PlayableGame;
}

/** Returns a copy of spec whose node (untyped) gadgets use the given symmetries. */
export function withNodeSymmetries(spec: ReductionSpec, symmetries: GadgetSpec['symmetries']): ReductionSpec {
  return {
    ...spec,
    gadgets: spec.gadgets.map((g) => (g.type === undefined ? { ...g, symmetries } : g)),
  };
}
