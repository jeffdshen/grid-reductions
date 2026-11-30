import { parseSAT } from '../../src/parser/sat/satParser';
import { ConfigurationResolver } from '../../src/transform/configurationResolver';
import { getRotations, getSymmetries } from '../../src/transform/gadgetUtils';
import { LPGadgetPlacer } from '../../src/transform/lpGadgetPlacer';
import { GadgetPlanarizer } from '../../src/transform/planar/gadgetPlanarizer';
import { GadgetSet } from '../../src/transform/planar/gadgetSet';
import { seededRandom } from '../../src/utils/random';
import { validatePlacement } from '../../src/verify/placementValidator';
import { readTestGadget } from '../helpers/resources';

describe('GadgetPlanarizer', () => {
  // candidates 0 is the Java search; otherwise candidates are compared by true area
  it.each([0, 4])('lays out a formula that places validly (candidates %i)', (candidates) => {
    const atomic = new ConfigurationResolver([], new Set(['AND', 'OR', 'VARIABLE', 'SPLIT', 'END'])).process(
      parseSAT('((x && y) || x) && x'),
    );

    const gadget = (name: string) => readTestGadget(`types/gadget/circuit/${name}.txt`);
    const gadgets = new GadgetSet(
      [gadget('wire_2'), gadget('wire_3')].flatMap(getSymmetries),
      getSymmetries(gadget('turn')),
      // the circuit crossover maps WEST -> NORTH, which is not a valid crossover
      getRotations(readTestGadget('transform/crossover.txt')),
      gadget('empty'),
      ['and', 'or', 'variable', 'split', 'end'].map(gadget),
    );

    const layout = new GadgetPlanarizer(gadgets, { random: seededRandom(4), candidates }).process(atomic);
    const placement = new LPGadgetPlacer(gadgets).place(layout);
    const check = validatePlacement(placement.config, placement.nodeGadgets, { layout: layout, atomic: atomic });
    expect(check.errors).toEqual([]);
  });

  it.each([-1, 0.5, Number.NaN])('rejects invalid candidates=%s', (candidates) => {
    const atomic = new ConfigurationResolver([], new Set(['AND', 'OR', 'VARIABLE', 'SPLIT', 'END'])).process(parseSAT('x'));
    const gadget = (name: string) => readTestGadget(`types/gadget/circuit/${name}.txt`);
    const gadgets = new GadgetSet(
      [gadget('wire_2'), gadget('wire_3')].flatMap(getSymmetries),
      getSymmetries(gadget('turn')),
      getRotations(readTestGadget('transform/crossover.txt')),
      gadget('empty'),
      ['and', 'or', 'variable', 'split', 'end'].map(gadget),
    );
    expect(() => new GadgetPlanarizer(gadgets, { candidates }).process(atomic)).toThrow(/candidates/);
  });
});
