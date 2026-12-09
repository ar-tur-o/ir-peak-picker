// RDKit (BSD-3-Clause), compiled to WebAssembly: about 7.5 MB, so it is loaded the first
// time a structure is entered, not with the app. Bundled with the app, so it works offline.

import type { RDKit } from './chemistry';

let loading: Promise<RDKit> | null = null;

export function loadRDKit(): Promise<RDKit> {
  loading ??= (async () => {
    const [{ default: init }, { default: wasmUrl }] = await Promise.all([
      import('@rdkit/rdkit'),
      import('@rdkit/rdkit/RDKit_minimal.wasm?url'),
    ]);
    return init({ locateFile: () => wasmUrl });
  })();
  // A failed load (offline on first use, say) can be tried again later.
  loading.catch(() => { loading = null; });
  return loading;
}
