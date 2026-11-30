import andFromNotNor from './default/configs/and-from-not-nor.txt?raw';
import nandFromNotAnd from './default/configs/nand-from-not-and.txt?raw';
import norFromNotOr from './default/configs/nor-from-not-or.txt?raw';
import notFromNand from './default/configs/not-from-nand.txt?raw';
import notFromNor from './default/configs/not-from-nor.txt?raw';
import orFromNotNand from './default/configs/or-from-not-nand.txt?raw';

/** The default configuration resources, keyed by their path relative to the Java /default resource root. */
export const DEFAULT_RESOURCES: Readonly<Record<string, string>> = {
  'configs/and-from-not-nor.txt': andFromNotNor,
  'configs/nand-from-not-and.txt': nandFromNotAnd,
  'configs/nor-from-not-or.txt': norFromNotOr,
  'configs/not-from-nand.txt': notFromNand,
  'configs/not-from-nor.txt': notFromNor,
  'configs/or-from-not-nand.txt': orFromNotNand,
};
