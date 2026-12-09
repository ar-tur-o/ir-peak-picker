// How the structure check judges peaks: the one place these thresholds are set.

export const STRUCTURE_CHECK = {
  /**
   * Hints only above this wavenumber (cm⁻¹). Below it, the fingerprint region, so many bands
   * overlap that a missing or unexpected peak says little.
   */
  above: 1500,
} as const;
// An expected band counts as missing only if a source calls it strong (s or m–s): see isDiagnostic in domain/structure.ts.
