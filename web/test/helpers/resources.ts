import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseGadget } from '../../src/parser/gadgetParser';
import type { Gadget } from '../../src/types/gadget';
import { JAVA_TEST_RESOURCES, readTestResource } from './examples';

export function readTestGadget(path: string): Gadget {
  return parseGadget(readTestResource(path), path);
}

/** All *.txt gadgets in a test resource directory, in file name order. */
export function readTestGadgetDir(dir: string): Gadget[] {
  return readdirSync(join(JAVA_TEST_RESOURCES, dir))
    .filter((f) => f.endsWith('.txt'))
    .sort()
    .map((f) => readTestGadget(`${dir}/${f}`));
}
