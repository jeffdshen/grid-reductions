import { parseCellConfiguration } from '../../../src/parser/cellConfigurationParser';
import { parseSAT } from '../../../src/parser/sat/satParser';
import { ConfigurationResolver } from '../../../src/transform/configurationResolver';
import { getRotations, getSymmetries } from '../../../src/transform/gadgetUtils';
import { BaseCost } from '../../../src/transform/planar/costFunction';
import { DijkstrasPather } from '../../../src/transform/planar/dijkstrasPather';
import { GadgetSet } from '../../../src/transform/planar/gadgetSet';
import { deleteNode, findReplacements } from '../../../src/transform/planar/planarUtils';
import { CellConfiguration } from '../../../src/types/configuration/cellConfiguration';
import { AtomicNode, Node, NodeType } from '../../../src/types/configuration/nodes';
import { Direction } from '../../../src/types/direction';
import { Side } from '../../../src/types/side';
import { seededRandom } from '../../../src/utils/random';
import { readTestResource } from '../../helpers/examples';
import { readTestGadget } from '../../helpers/resources';

describe('deleteNode', () => {
  it('returns the live ends of the deleted wires', () => {
    const grid = parseCellConfiguration(readTestResource('transform/planar/layouts/akari-layout.txt'), 'akari-layout');
    const sides = deleteNode(grid, new AtomicNode([], new Node(NodeType.LABELLED, 'NOT', 4, 1, 1)));
    expect(sides).toEqual([new Side(6, 13, Direction.SOUTH), new Side(14, 11, Direction.WEST)]);
  });
});

describe('DijkstrasPather', () => {
  it('does not collide key when target.opposite() is outside the grid', () => {
    const g = (name: string) => readTestGadget(`types/gadget/circuit/${name}.txt`);
    const gadgets = new GadgetSet(
      [g('wire_2'), g('wire_3')].flatMap(getSymmetries),
      getSymmetries(g('turn')),
      getRotations(readTestGadget('transform/crossover.txt')),
      g('empty'),
      [],
    );
    const grid = new CellConfiguration(4, 4);
    const cost = new BaseCost(grid, gadgets);
    // (1, 0, NORTH).opposite() is (1, -1, SOUTH), whose raw key would wrap to (0, 3, SOUTH)
    const start = new Side(0, 2, Direction.SOUTH);
    const targetOutOfBounds = new Side(1, 0, Direction.NORTH);
    const pather = new DijkstrasPather(grid, start, cost, false, targetOutOfBounds);
    expect(pather.canReach(new Side(2, 2, Direction.WEST))).toBe(true);
    expect(pather.canReach(targetOutOfBounds)).toBe(false);
  });
});

describe('findReplacements', () => {
  it('returns empty array when count is 0 or negative', () => {
    const g = (name: string) => readTestGadget(`types/gadget/circuit/${name}.txt`);
    const gadgets = new GadgetSet(
      [g('wire_2'), g('wire_3')].flatMap(getSymmetries),
      getSymmetries(g('turn')),
      getRotations(readTestGadget('transform/crossover.txt')),
      g('empty'),
      [g('variable')],
    );
    const config = new ConfigurationResolver([], new Set(['VARIABLE', 'END'])).process(parseSAT('x'));
    const node = [...config.getNodes()][0];
    const grid = new CellConfiguration(5, 5);
    const nodeGrid = new CellConfiguration(1, 1);
    expect(findReplacements(grid, config, node, [nodeGrid], new BaseCost(grid, gadgets), 0, seededRandom(0), 0)).toEqual([]);
    expect(findReplacements(grid, config, node, [nodeGrid], new BaseCost(grid, gadgets), 0, seededRandom(0), -2)).toEqual([]);
  });
});
