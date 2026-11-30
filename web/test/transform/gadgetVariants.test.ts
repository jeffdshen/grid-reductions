import { parseGadget } from '../../src/parser/gadgetParser';
import { clockwise } from '../../src/transform/gadgetUtils';
import { expandGadget, toVariants, VariantCollector } from '../../src/transform/gadgetVariants';

// 2x1 gadget: input on the west of (0,0), output on the south of (1,0)
const G = parseGadget(['G', '2\t1', '_\t_\t_\t_', 'I_0\t>\ta\t_', '_\t_\tO_0\t_'].join('\n'));

describe('expandGadget', () => {
  it('names the symmetries', () => {
    expect(expandGadget(G).map(([k]) => k)).toEqual(['r0']);
    expect(expandGadget(G, { symmetries: 'rotation' }).map(([k]) => k)).toEqual(['r0', 'r90', 'r180', 'r270']);
    expect(expandGadget(G, { symmetries: 'all', variant: 'alt' }).map(([k]) => k)).toEqual([
      'alt/r0',
      'alt/r90',
      'alt/r180',
      'alt/r270',
      'alt/t0',
      'alt/t90',
      'alt/t180',
      'alt/t270',
    ]);
    expect(() => expandGadget(G, { variant: '1x' })).toThrow(/Invalid variant name/);
  });

  it('maps cells only when cell transforms are given', () => {
    const [, plain] = expandGadget(G, { symmetries: 'rotation' })[1];
    expect(plain.key()).toBe(clockwise(G).key());
    expect(plain.getCellXY(0, 0)).toBe('>');

    const transforms = { rotate: { '>': 'V', V: '<', '<': '^', '^': '>' }, transpose: { '>': 'V' } };
    const named = new Map(expandGadget(G, { symmetries: 'all', cellTransforms: transforms }));
    expect(named.get('r90')?.getCellXY(0, 0)).toBe('V');
    expect(named.get('r180')?.getCellXY(1, 0)).toBe('<');
    expect(named.get('t0')?.getCellXY(0, 0)).toBe('V');
    expect(named.get('t90')?.getCellXY(1, 0)).toBe('<');
    // unmapped cells are unchanged
    expect(named.get('r90')?.getCellXY(0, 1)).toBe('a');
  });
});

describe('VariantCollector', () => {
  it('requires distinct variant names for alternatives of the same gadget', () => {
    const collector = new VariantCollector();
    collector.addAll(expandGadget(G, { symmetries: 'rotation' }));
    expect(() => collector.addAll(expandGadget(clockwise(G)))).toThrow(/Duplicate variant G r0/);
    collector.addAll(expandGadget(clockwise(clockwise(G)), { variant: 'alt' }));
    expect(collector.variants().map((v) => [v.key, v.aliases])).toEqual([
      ['r0', []],
      ['r90', []],
      ['r180', ['alt/r0']],
      ['r270', []],
    ]);
  });

  it('merges identical gadgets into aliases', () => {
    const blank = parseGadget(['B', '1\t1', '_\t_\t_', '_\tx\t_', '_\t_\t_'].join('\n'));
    const variants = toVariants(expandGadget(blank, { symmetries: 'all' }).map(([key, gadget]) => ({ key, gadget, aliases: [] })));
    expect(variants).toHaveLength(1);
    expect(variants[0].key).toBe('r0');
    expect(variants[0].aliases).toEqual(['r90', 'r180', 'r270', 't0', 't90', 't180', 't270']);
  });
});
