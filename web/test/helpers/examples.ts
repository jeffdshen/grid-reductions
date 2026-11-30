import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { EXAMPLES } from '../../src/examples';
import { loadReductionData, type ReductionData } from '../../src/reduction/reductionData';
import type { ReductionSpec } from '../../src/reduction/spec';

export const EXAMPLES_DIR = resolve(__dirname, '../../../examples');
export const JAVA_TEST_RESOURCES = resolve(__dirname, '../../../src/test/resources');

export function readExample(base: string, path: string): string {
  return readFileSync(join(EXAMPLES_DIR, base, path), 'utf8');
}

export function readTestResource(path: string): string {
  return readFileSync(join(JAVA_TEST_RESOURCES, path), 'utf8');
}

export function getSpec(name: string): ReductionSpec {
  const spec = EXAMPLES.find((e) => e.name === name);
  if (spec === undefined) throw new Error(`Unknown example ${name}`);
  return spec;
}

export function loadExample(name: string): Promise<ReductionData> {
  const spec = getSpec(name);
  return loadReductionData(spec, (p) => readExample(spec.base, p));
}
