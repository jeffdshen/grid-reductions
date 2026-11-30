import { parseCellConfiguration } from '../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../src/reduction/pipeline';
import { GadgetConfiguration } from '../../src/types/configuration/gadgetConfiguration';
import { Gadget } from '../../src/types/gadget';
import { Location } from '../../src/types/location';
import { validatePlacement } from '../../src/verify/placementValidator';
import { loadExample, readExample } from '../helpers/examples';

async function placeAkari() {
  const pipeline = new ReductionPipeline(await loadExample('Akari'));
  const layout = parseCellConfiguration(readExample('Akari', 'akari-layout.txt'));
  return { pipeline, layout, placement: pipeline.align(layout) };
}

function copyWithout(
  config: GadgetConfiguration,
  skip: number,
  shift?: { id: number; by: Location },
  replace?: { id: number; gadget: Gadget },
) {
  const copy = new GadgetConfiguration();
  const ids = new Map<number, number>();
  for (const { id, gadget, offset } of config.getPlacements()) {
    if (id === skip) continue;
    const g = replace?.id === id ? replace.gadget : gadget;
    ids.set(id, copy.connect(shift?.id === id ? offset.add(shift.by) : offset, g));
  }
  return { copy, ids };
}

function renamed(g: Gadget, name: string): Gadget {
  const cells = Array.from({ length: g.sizeX }, (_, x) => Array.from({ length: g.sizeY }, (_, y) => g.getCellXY(x, y)));
  return new Gadget(name, cells, g.getInputs(), g.getOutputs());
}

describe('validatePlacement', () => {
  it('reports a missing routing gadget', async () => {
    const { layout, placement } = await placeAkari();
    const nodeIds = new Set(placement.nodeGadgets.values());
    const routing = [...placement.config.getPlacements()].find((p) => !nodeIds.has(p.id)) as { id: number };
    const { copy, ids } = copyWithout(placement.config, routing.id);
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    const errors = validatePlacement(copy, nodeGadgets, { layout: layout }).errors;
    expect(errors.some((e) => e.startsWith('Dangling'))).toBe(true);
    expect(errors.some((e) => e.startsWith('placement vs layout: missing'))).toBe(true);
  });

  it('reports overlapping gadgets', async () => {
    const { layout, placement } = await placeAkari();
    const [first] = placement.config.getPlacements();
    const { copy, ids } = copyWithout(placement.config, -1, { id: first.id, by: new Location(1, 0) });
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    expect(validatePlacement(copy, nodeGadgets, { layout: layout }).errors.some((e) => e.includes('overlap'))).toBe(true);
  });

  it('reports a netlist that differs from the layout', async () => {
    const { layout, placement } = await placeAkari();
    const entries = [...placement.nodeGadgets];
    const swapped = new Map(entries);
    // swap two nodes of the same gadget type so the physical placement stays sound
    const byName = new Map<string, string[]>();
    const names = new Map([...placement.config.getPlacements()].map((p) => [p.id, p.gadget.name]));
    for (const [k, v] of entries) byName.set(names.get(v) as string, [...(byName.get(names.get(v) as string) ?? []), k]);
    const pair = [...byName.values()].find((ks) => ks.length >= 2) as string[];
    swapped.set(pair[0], placement.nodeGadgets.get(pair[1]) as number);
    swapped.set(pair[1], placement.nodeGadgets.get(pair[0]) as number);
    const errors = validatePlacement(placement.config, swapped, { layout: layout }).errors;
    expect(errors.some((e) => e.startsWith('placement vs layout'))).toBe(true);
    expect(errors.some((e) => e.startsWith('Dangling') || e.includes('overlap'))).toBe(false);
  });

  it('reports a node implemented by the wrong gadget', async () => {
    const { layout, placement } = await placeAkari();
    const gadgets = new Map([...placement.config.getPlacements()].map((p) => [p.id, p.gadget]));
    const [node, id] = [...placement.nodeGadgets].find(([, v]) => gadgets.get(v)?.name === 'AND') as [string, number];
    const fake = renamed(gadgets.get(id) as Gadget, 'OR');
    const { copy, ids } = copyWithout(placement.config, -1, undefined, { id, gadget: fake });
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    const errors = validatePlacement(copy, nodeGadgets, { layout }).errors;
    expect(errors).toEqual([`placement vs layout: node ${node} is OR, expected AND`]);
  });

  it('reports gadgets that are not on any trace', async () => {
    const { pipeline, layout, placement } = await placeAkari();
    const [placed] = [...placement.config.getPlacements()].filter((p) => p.gadget.name === 'VARIABLE');
    const variable = placed.gadget;
    const out = variable.getOutput(0);
    const end = pipeline.gadgetSet
      .getVariants('END')
      .map((v) => v.gadget)
      .find((g) => g.getInput(0).direction === out.direction.opposite()) as Gadget;
    // a stray VARIABLE -> END pair beyond the placement, with all ports connected
    const at = new Location(placement.config.toGrid(".").sizeX + 50, 50);
    const target = out.add(at).opposite().location;
    const endAt = new Location(target.x - end.getInput(0).location.x, target.y - end.getInput(0).location.y);
    const { copy, ids } = copyWithout(placement.config, -1);
    const strays = [copy.connect(at, variable), copy.connect(endAt, end)];
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    const errors = validatePlacement(copy, nodeGadgets, { layout }).errors;
    expect(errors).toEqual(strays.map((id, i) => `Gadget ${id} (${['VARIABLE', 'END'][i]}) is not on any trace`));
  });
});
