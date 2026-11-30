import { parseConfiguration } from '../../src/parser/configurationParser';
import { NodeType, type Node, type Port } from '../../src/types/configuration/nodes';
import { readTestResource } from '../helpers/examples';

function expectPort(port: Port, node: Node, portNumber: number, isInput: boolean): void {
  expect(port.portNumber).toBe(portNumber);
  expect(port.id).toBe(node.id);
  expect(port.isInput()).toBe(isInput);
}

describe('parseConfiguration', () => {
  it('parses nodes, ports and connections', () => {
    const cfg = parseConfiguration(readTestResource('parser/nand.txt'), 'nand.txt');
    expect(cfg.name).toBe('NAND');
    expect([...cfg.getNodes()].map((n) => n.id)).toEqual([0, 1, 2, 4]);

    const input = cfg.getNode(0);
    const andNode = cfg.getNode(1);
    const notNode = cfg.getNode(2);
    const out = cfg.getNode(4);
    expect(cfg.input).toBe(input);
    expect(cfg.output).toBe(out);

    expect(input.id).toBe(0);
    expect(input.inputSize()).toBe(0);
    expect(input.type).toBe(NodeType.INPUT);
    expect(input.outputSize()).toBe(2);
    expectPort(input.getOutputPort(0), input, 0, false);
    expectPort(input.getOutputPort(1), input, 1, false);

    expect(andNode.id).toBe(1);
    expect(andNode.inputSize()).toBe(2);
    expect(andNode.type).toBe(NodeType.LABELLED);
    expect(andNode.outputSize()).toBe(1);
    expect(andNode.name).toBe('AND');
    expectPort(andNode.getInputPort(0), andNode, 0, true);
    expectPort(andNode.getInputPort(1), andNode, 1, true);
    expectPort(andNode.getOutputPort(0), andNode, 0, false);

    expect(notNode.id).toBe(2);
    expect(notNode.inputSize()).toBe(1);
    expect(notNode.type).toBe(NodeType.LABELLED);
    expect(notNode.outputSize()).toBe(1);
    expect(notNode.name).toBe('NOT');
    expectPort(notNode.getInputPort(0), notNode, 0, true);
    expectPort(notNode.getOutputPort(0), notNode, 0, false);

    expect(out.id).toBe(4);
    expect(out.inputSize()).toBe(1);
    expect(out.type).toBe(NodeType.OUTPUT);
    expect(out.outputSize()).toBe(0);
    expectPort(out.getInputPort(0), out, 0, true);

    expect(cfg.getPort(input.getOutputPort(0))).toEqual(andNode.getInputPort(1));
    expect(cfg.getPort(input.getOutputPort(1))).toEqual(andNode.getInputPort(0));
    expect(cfg.getPort(andNode.getInputPort(0))).toEqual(input.getOutputPort(1));
    expect(cfg.getPort(andNode.getInputPort(1))).toEqual(input.getOutputPort(0));

    expect(cfg.getPort(andNode.getOutputPort(0))).toEqual(notNode.getInputPort(0));
    expect(cfg.getPort(notNode.getInputPort(0))).toEqual(andNode.getOutputPort(0));

    expect(cfg.getPort(out.getInputPort(0))).toEqual(notNode.getOutputPort(0));
    expect(cfg.getPort(notNode.getOutputPort(0))).toEqual(out.getInputPort(0));
  });
});
