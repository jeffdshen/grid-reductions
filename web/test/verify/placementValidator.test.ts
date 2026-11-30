import { parseCellConfiguration } from '../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../src/reduction/pipeline';
import { GadgetConfiguration } from '../../src/types/configuration/gadgetConfiguration';
import { Location } from '../../src/types/location';
import { validatePlacement } from '../../src/verify/placementValidator';
import { loadExample, readExample } from '../helpers/examples';

async function placeAkari() {
  const pipeline = new ReductionPipeline(await loadExample('Akari'));
  const layout = parseCellConfiguration(readExample('Akari', 'akari-layout.txt'));
  return { pipeline, layout, placement: pipeline.align(layout) };
}

function copyWithout(config: GadgetConfiguration, skip: number, shift?: { id: number; by: Location }) {
  const copy = new GadgetConfiguration();
  const ids = new Map<number, number>();
  for (const { id, gadget, offset } of config.getPlacements()) {
    if (id === skip) continue;
    ids.set(id, copy.connect(shift?.id === id ? offset.add(shift.by) : offset, gadget));
  }
  return { copy, ids };
}

describe('validatePlacement', () => {
  it('reports a missing routing gadget', async () => {
    const { layout, placement } = await placeAkari();
    const nodeIds = new Set(placement.nodeGadgets.values());
    const routing = [...placement.config.getPlacements()].find((p) => !nodeIds.has(p.id)) as { id: number };
    const { copy, ids } = copyWithout(placement.config, routing.id);
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    const errors = validatePlacement(layout, copy, nodeGadgets).errors;
    expect(errors.some((e) => e.startsWith('Dangling'))).toBe(true);
    expect(errors.some((e) => e.startsWith('placement vs layout: missing'))).toBe(true);
  });

  it('reports overlapping gadgets', async () => {
    const { layout, placement } = await placeAkari();
    const [first] = placement.config.getPlacements();
    const { copy, ids } = copyWithout(placement.config, -1, { id: first.id, by: new Location(1, 0) });
    const nodeGadgets = new Map([...placement.nodeGadgets].map(([k, v]) => [k, ids.get(v) as number]));
    expect(validatePlacement(layout, copy, nodeGadgets).errors.some((e) => e.includes('overlap'))).toBe(true);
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
    const errors = validatePlacement(layout, placement.config, swapped).errors;
    expect(errors.some((e) => e.startsWith('placement vs layout'))).toBe(true);
    expect(errors.some((e) => e.startsWith('Dangling') || e.includes('overlap'))).toBe(false);
  });
});
