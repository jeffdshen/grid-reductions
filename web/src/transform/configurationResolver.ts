import { AtomicConfiguration } from '../types/configuration/atomicConfiguration';
import type { Configuration } from '../types/configuration/configuration';
import { NodeType } from '../types/configuration/nodes';

/**
 * Chooses substitution configurations so that every label in the problem can be built from atoms
 * (gadget names). For each label, the first buildable substitution (in the given order) is used.
 */
export class ConfigurationResolver {
  constructor(
    private readonly subs: readonly Configuration[],
    private readonly atoms: ReadonlySet<string>,
  ) {}

  process(problem: Configuration): AtomicConfiguration {
    const chosenSubs = new Map<string, Configuration>();
    const available = new Set(this.atoms);
    const dependencies = new Map<string, Set<string>>();
    let shouldRetry = true;
    while (shouldRetry) {
      shouldRetry = false;
      for (const sub of this.subs) {
        if (available.has(sub.name)) continue;
        let canBuild = true;
        const neededNames = new Set<string>();
        for (const node of sub.getNodes()) {
          if (node.type !== NodeType.LABELLED) continue;
          if (!available.has(node.name)) {
            canBuild = false;
            break;
          }
          neededNames.add(node.name);
        }
        if (canBuild) {
          available.add(sub.name);
          dependencies.set(sub.name, neededNames);
          chosenSubs.set(sub.name, sub);
          shouldRetry = true;
        }
      }
    }
    const needed = new Set<string>();
    const addDependencies = (name: string) => {
      if (needed.has(name)) return;
      needed.add(name);
      for (const dep of dependencies.get(name) ?? []) addDependencies(dep);
    };
    for (const node of problem.getNodes()) {
      if (node.type === NodeType.LABELLED) addDependencies(node.name);
    }
    for (const name of needed) {
      if (!available.has(name)) throw new Error(`No gadget or substitution available for "${name}"`);
    }
    const usedSubs: Configuration[] = [];
    for (const name of needed) {
      const sub = chosenSubs.get(name);
      if (sub !== undefined) usedSubs.push(sub);
    }
    return new AtomicConfiguration(problem, usedSubs, this.atoms);
  }
}
