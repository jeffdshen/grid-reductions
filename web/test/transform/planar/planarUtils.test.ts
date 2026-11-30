import { parseCellConfiguration } from '../../../src/parser/cellConfigurationParser';
import { deleteNode } from '../../../src/transform/planar/planarUtils';
import { AtomicNode, Node, NodeType } from '../../../src/types/configuration/nodes';
import { Direction } from '../../../src/types/direction';
import { Side } from '../../../src/types/side';
import { readTestResource } from '../../helpers/examples';

describe('deleteNode', () => {
  it('returns the live ends of the deleted wires', () => {
    const grid = parseCellConfiguration(readTestResource('transform/planar/layouts/akari-layout.txt'), 'akari-layout');
    const sides = deleteNode(grid, new AtomicNode([], new Node(NodeType.LABELLED, 'NOT', 4, 1, 1)));
    expect(sides).toEqual([new Side(6, 13, Direction.SOUTH), new Side(14, 11, Direction.WEST)]);
  });
});
