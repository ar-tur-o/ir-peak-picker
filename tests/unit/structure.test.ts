// The structure check, on real molecules and the real catalogue.
import init from '@rdkit/rdkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOGUE, ENTRIES } from '../../src/domain/assignment-data';
import { checkStructure } from '../../src/domain/structure';
import { createMatcher, parseSmiles, type RDKit } from '../../src/media/chemistry';

let rdkit: RDKit;
let matcher: ReturnType<typeof createMatcher>;
beforeAll(async () => {
  rdkit = await init();
  matcher = createMatcher(rdkit, ENTRIES);
});
afterAll(() => matcher.dispose());

/** The check for a structure and peaks at these wavenumbers (ids 1, 2, …). */
function check(smiles: string, wavenumbers: number[]) {
  const mol = parseSmiles(rdkit, smiles)!;
  const groups = matcher.match(mol);
  mol.delete();
  return checkStructure(CATALOGUE, groups, wavenumbers.map((wavenumber, i) => ({ id: i + 1, wavenumber })));
}
const missingIds = (result: ReturnType<typeof check>) => result.missing.map((m) => m.entries.map((e) => e.id));

const CAFFEINE = 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C';

describe('the structure check', () => {
  it('expects caffeine\'s groups, and the general entries above them', () => {
    const { expected } = check(CAFFEINE, []);
    for (const id of ['c=o-stretching-tertiary-amide-free-associated-1630', 'c=o-stretching-amide', 'c=o-stretching-carbonyl']) {
      expect(expected.has(id), id).toBe(true);
    }
    expect(expected.has('o-h-stretching-alcohol')).toBe(false);
  });

  it('finds nothing amiss in caffeine\'s main bands', () => {
    const result = check(CAFFEINE, [2955, 1700, 1658]);
    expect(result.missing).toEqual([]);
    expect(result.unexplained).toEqual([]);
  });

  it('misses caffeine\'s carbonyls once, though it has two, with both groups\' atoms to highlight', () => {
    const result = check(CAFFEINE, [2955]);
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0].entries.map((e) => e.id).sort()).toEqual([
      'c=o-stretching-tertiary-amide-free-associated-1630', 'c=o-stretching-δ-lactam-γ-1750-1700-β-1760-1730',
    ].sort());
    expect(result.missing[0].atoms.length).toBeGreaterThanOrEqual(4); // two C=O
  });

  it('flags a peak the structure does not account for, above the fingerprint region only', () => {
    const result = check(CAFFEINE, [3400, 2955, 1700, 1658, 1200]);
    expect(result.unexplained).toEqual([1]);
  });

  it('counts an acid\'s monomer and dimer bands as alternatives: one peak covers both', () => {
    const result = check('CC(=O)O', [1712]);
    // The C=O is accounted for; the broad acid O–H is not.
    expect(missingIds(result)).toEqual([['o-h-stretching-carboxylic-acid-usually-centered-on-3000-cm']]);
  });

  it('checks each carbonyl of a molecule on its own', () => {
    const result = check('CCOC(=O)CC(C)=O', [2980, 1745]); // ethyl acetoacetate: the ester's band only
    expect(missingIds(result)).toEqual([['c=o-stretching-aliphatic-ketone-or-cyclohexanone-or-cyclopentenone']]);
  });

  it('never flags CO₂ from the air', () => {
    expect(check('CCO', [3350, 2970, 2349]).unexplained).toEqual([]);
  });
});
