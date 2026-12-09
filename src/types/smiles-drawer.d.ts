// The parts of smiles-drawer (which ships no types) that the app uses.
declare module 'smiles-drawer' {
  export interface ParseTree { readonly __parseTree: unique symbol }
  export class SvgDrawer {
    constructor(options: { width?: number; height?: number; padding?: number });
    draw(tree: ParseTree, target: SVGSVGElement, theme: string, weights: null, infoOnly: boolean): void;
  }
  const SmilesDrawer: {
    parse(smiles: string, success: (tree: ParseTree) => void, error: (error: unknown) => void): void;
    SvgDrawer: typeof SvgDrawer;
  };
  export default SmilesDrawer;
}
