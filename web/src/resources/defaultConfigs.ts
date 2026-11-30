import andFromNotNor from './default/configs/and-from-not-nor.txt?raw';
import falseFromVariable from './default/configs/false-from-variable.txt?raw';
import nandFromNotAnd from './default/configs/nand-from-not-and.txt?raw';
import norFromNotOr from './default/configs/nor-from-not-or.txt?raw';
import notFromNand from './default/configs/not-from-nand.txt?raw';
import notFromNor from './default/configs/not-from-nor.txt?raw';
import orFromNotNand from './default/configs/or-from-not-nand.txt?raw';
import trueFromVariable from './default/configs/true-from-variable.txt?raw';
import xnorFromAndOrNor from './default/configs/xnor-from-and-or-nor.txt?raw';
import xorFromAndOrNand from './default/configs/xor-from-and-or-nand.txt?raw';

/**
 * The default configuration resources, keyed by their path relative to the Java /default resource root.
 * The XOR, XNOR, TRUE and FALSE configurations are web-only.
 */
export const DEFAULT_RESOURCES: Readonly<Record<string, string>> = {
  'configs/and-from-not-nor.txt': andFromNotNor,
  'configs/false-from-variable.txt': falseFromVariable,
  'configs/nand-from-not-and.txt': nandFromNotAnd,
  'configs/nor-from-not-or.txt': norFromNotOr,
  'configs/not-from-nand.txt': notFromNand,
  'configs/not-from-nor.txt': notFromNor,
  'configs/or-from-not-nand.txt': orFromNotNand,
  'configs/true-from-variable.txt': trueFromVariable,
  'configs/xnor-from-and-or-nor.txt': xnorFromAndOrNor,
  'configs/xor-from-and-or-nand.txt': xorFromAndOrNand,
};
