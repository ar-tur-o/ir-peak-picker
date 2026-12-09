// The catalogue's SMARTS patterns, checked against real molecules with RDKit (in Node).
import init from '@rdkit/rdkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENTRIES } from '../../src/domain/assignment-data';
import { createMatcher, drawStructure, parseSmiles, type GroupMatches, type RDKit } from '../../src/media/chemistry';

// Short names for the entries the table refers to.
const E = {
  alkaneCH: 'c-h-stretching-alkane', aromaticCH: 'c-h-stretching-aromatic', methyl: 'c-h-bending-alkane-methyl-group',
  carbonyl: 'c=o-stretching-carbonyl', amide: 'c=o-stretching-amide',
  primaryAmide: 'c=o-stretching-primary-amide-free-associated-1650', secondaryAmide: 'c=o-stretching-secondary-amide-free-associated-1640',
  tertiaryAmide: 'c=o-stretching-tertiary-amide-free-associated-1630', aromaticAmide: 'c=o-stretching-aromatic-amide',
  lactam: 'c=o-stretching-δ-lactam-γ-1750-1700-β-1760-1730',
  ketone: 'c=o-stretching-aliphatic-ketone-or-cyclohexanone-or-cyclopentenone', conjKetone: 'c=o-stretching-conjugated-ketone',
  cyclopentanone: 'c=o-stretching-cyclopentanone', cyclobutanone: 'c=o-stretching-cyclobutanone',
  aldehyde: 'c=o-stretching-aldehyde', conjAldehyde: 'c=o-stretching-conjugated-aldehyde', aldehydeCH: 'c-h-stretching-aldehyde-doublet',
  acidMonomer: 'c=o-stretching-carboxylic-acid-monomer', acidDimer: 'c=o-stretching-carboxylic-acid-dimer',
  conjAcid: 'c=o-stretching-conjugated-acid-dimer', acidOH: 'o-h-stretching-carboxylic-acid-usually-centered-on-3000-cm',
  ester: 'c=o-stretching-esters-6-membered-lactone', esterCO: 'c-o-stretching-ester', aromaticEster: 'c=o-stretching-aromatic-ester',
  unsatEster: 'c=o-stretching-α-β-unsaturated-ester-or-formates', vinylEster: 'c=o-stretching-vinyl-phenyl-ester',
  lactone: 'c=o-stretching-δ-lactone-γ-1770', acidHalide: 'c=o-stretching-acid-halide', conjAcidHalide: 'c=o-stretching-conjugated-acid-halide',
  anhydride: 'c=o-stretching-anhydride', anhydrideCOC: 'co-o-co-stretching-anhydride',
  alcoholOH: 'o-h-stretching-alcohol', bondedOH: 'o-h-stretching-alcohol-intermolecular-bonded',
  primaryCO: 'c-o-stretching-primary-alcohol', secondaryCO: 'c-o-stretching-secondary-alcohol', tertiaryCO: 'c-o-stretching-tertiary-alcohol',
  phenolOH: 'o-h-bending-phenol', ether: 'c-o-stretching-aliphatic-ether', arylEther: 'c-o-stretching-alkyl-aryl-ether',
  amineNH: 'n-h-stretching-amine', primaryAmine: 'n-h-stretching-primary-amine', secondaryAmine: 'n-h-stretching-secondary-amine',
  amineCN: 'c-n-stretching-amine', aromaticAmineCN: 'c-n-stretching-aromatic-amine',
  nitrile: 'c≡n-stretching-nitrile', alkyne: 'c≡c-stretching-alkyne', terminalAlkyne: 'c≡c-stretching-alkyne-monosubstituted',
  alkyneCH: 'c-h-stretching-alkyne', internalAlkyne: 'c≡c-stretching-alkyne-disubstituted',
  alkene: 'c=c-stretching-alkene', vinyl: 'c=c-stretching-alkene-monosubstituted', trans: 'c=c-stretching-alkene-disubstituted-trans',
  cis: 'c=c-stretching-alkene-disubstituted-cis', cyclicAlkene: 'c=c-stretching-cyclic-alkene',
  aromaticRing: 'c=c-stretching-aromatic', mono: 'c-h-bending-monosubstituted-benzene-derivative', ortho: 'c-h-bending-1-2-disubstituted',
  meta: 'c-h-bending-1-3-disubstituted', para: 'c-h-bending-1-4-disubstituted-or-1-2-3-4-tetrasubstituted',
  sym135: 'c-h-bending-1-3-5-trisubstituted', nitro: 'n-o-stretching-nitro-compound', sulfoxide: 's=o-stretching-sulfoxide',
  sulfonamide: 's=o-stretching-sulfonamide', thiol: 's-h-stretching-thiol', co2: 'o=c=o-stretching-carbon-dioxide',
} as const;
type Key = keyof typeof E;

const MOLECULES: { name: string; smiles: string; must: Key[]; mustNot: Key[] }[] = [
  { name: 'caffeine', smiles: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C',
    must: ['carbonyl', 'amide', 'tertiaryAmide', 'lactam', 'alkaneCH', 'aromaticCH', 'methyl'],
    mustNot: ['ketone', 'ester', 'aldehyde', 'acidMonomer', 'alcoholOH', 'amineNH', 'primaryAmide', 'secondaryAmide', 'alkene', 'aromaticRing', 'amineCN'] },
  { name: 'acetone', smiles: 'CC(=O)C', must: ['carbonyl', 'ketone', 'methyl'], mustNot: ['conjKetone', 'ester', 'aldehyde', 'cyclopentanone'] },
  { name: 'cyclopentanone', smiles: 'O=C1CCCC1', must: ['cyclopentanone'], mustNot: ['ketone', 'cyclobutanone'] },
  { name: 'cyclobutanone', smiles: 'O=C1CCC1', must: ['cyclobutanone'], mustNot: ['ketone', 'cyclopentanone'] },
  { name: 'acetophenone', smiles: 'CC(=O)c1ccccc1', must: ['conjKetone', 'aromaticRing', 'mono'], mustNot: ['ketone', 'aldehyde'] },
  { name: 'acetaldehyde', smiles: 'CC=O', must: ['aldehyde', 'aldehydeCH'], mustNot: ['ketone', 'conjAldehyde'] },
  { name: 'benzaldehyde', smiles: 'O=Cc1ccccc1', must: ['conjAldehyde', 'aldehydeCH'], mustNot: ['aldehyde', 'ketone', 'conjKetone'] },
  { name: 'acetic acid', smiles: 'CC(=O)O', must: ['acidMonomer', 'acidDimer', 'acidOH'], mustNot: ['ester', 'alcoholOH', 'conjAcid', 'ketone'] },
  { name: 'benzoic acid', smiles: 'OC(=O)c1ccccc1', must: ['acidMonomer', 'conjAcid', 'acidOH'], mustNot: ['acidDimer', 'alcoholOH'] },
  { name: 'ethyl acetate', smiles: 'CCOC(C)=O', must: ['ester', 'esterCO'], mustNot: ['ketone', 'acidMonomer', 'ether', 'vinylEster', 'aromaticEster'] },
  { name: 'ethyl benzoate', smiles: 'CCOC(=O)c1ccccc1', must: ['aromaticEster', 'esterCO'], mustNot: ['ester', 'unsatEster', 'conjKetone'] },
  { name: 'methyl acrylate', smiles: 'C=CC(=O)OC', must: ['unsatEster', 'vinyl'], mustNot: ['ester', 'conjKetone'] },
  { name: 'phenyl acetate', smiles: 'CC(=O)Oc1ccccc1', must: ['vinylEster'], mustNot: ['ester', 'arylEther'] },
  { name: 'δ-valerolactone', smiles: 'O=C1CCCCO1', must: ['ester', 'lactone'], mustNot: ['ketone', 'ether'] },
  { name: 'acetyl chloride', smiles: 'CC(Cl)=O', must: ['acidHalide'], mustNot: ['conjAcidHalide', 'ketone'] },
  { name: 'benzoyl chloride', smiles: 'ClC(=O)c1ccccc1', must: ['conjAcidHalide'], mustNot: ['acidHalide'] },
  { name: 'acetic anhydride', smiles: 'CC(=O)OC(C)=O', must: ['anhydride', 'anhydrideCOC'], mustNot: ['ester', 'esterCO', 'ketone'] },
  { name: 'acetamide', smiles: 'CC(N)=O', must: ['amide', 'primaryAmide'], mustNot: ['amineNH', 'ketone', 'secondaryAmide'] },
  { name: 'N-methylacetamide', smiles: 'CNC(C)=O', must: ['secondaryAmide'], mustNot: ['primaryAmide', 'tertiaryAmide', 'amineNH', 'amineCN'] },
  { name: 'N,N-dimethylacetamide', smiles: 'CN(C)C(C)=O', must: ['tertiaryAmide'], mustNot: ['secondaryAmide', 'amineCN'] },
  { name: 'benzamide', smiles: 'NC(=O)c1ccccc1', must: ['primaryAmide', 'aromaticAmide'], mustNot: ['amineNH', 'conjKetone'] },
  { name: 'acetaminophen', smiles: 'CC(=O)Nc1ccc(O)cc1', must: ['secondaryAmide', 'alcoholOH', 'phenolOH', 'para'], mustNot: ['amineNH', 'aromaticAmineCN', 'acidMonomer'] },
  { name: 'aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O', must: ['vinylEster', 'conjAcid', 'acidOH', 'ortho'], mustNot: ['ester', 'alcoholOH', 'ketone'] },
  { name: 'ethyl acetoacetate', smiles: 'CCOC(=O)CC(C)=O', must: ['ester', 'ketone'], mustNot: ['conjKetone', 'acidMonomer'] },
  { name: 'ethanol', smiles: 'CCO', must: ['alcoholOH', 'bondedOH', 'primaryCO'], mustNot: ['secondaryCO', 'ether', 'acidOH'] },
  { name: '2-propanol', smiles: 'CC(C)O', must: ['secondaryCO'], mustNot: ['primaryCO', 'tertiaryCO'] },
  { name: 'tert-butanol', smiles: 'CC(C)(C)O', must: ['tertiaryCO'], mustNot: ['primaryCO', 'secondaryCO'] },
  { name: 'diethyl ether', smiles: 'CCOCC', must: ['ether'], mustNot: ['alcoholOH', 'esterCO'] },
  { name: 'anisole', smiles: 'COc1ccccc1', must: ['arylEther', 'mono'], mustNot: ['ether', 'alcoholOH'] },
  { name: 'ethylamine', smiles: 'CCN', must: ['amineNH', 'primaryAmine', 'amineCN'], mustNot: ['secondaryAmine', 'amide'] },
  { name: 'diethylamine', smiles: 'CCNCC', must: ['secondaryAmine', 'amineCN'], mustNot: ['primaryAmine'] },
  { name: 'triethylamine', smiles: 'CCN(CC)CC', must: ['amineCN'], mustNot: ['amineNH'] },
  { name: 'aniline', smiles: 'Nc1ccccc1', must: ['primaryAmine', 'aromaticAmineCN'], mustNot: ['amineCN', 'amide'] },
  { name: 'nitrobenzene', smiles: 'O=[N+]([O-])c1ccccc1', must: ['nitro', 'mono'], mustNot: ['aromaticAmineCN', 'amineNH'] },
  { name: 'acetonitrile', smiles: 'CC#N', must: ['nitrile'], mustNot: ['alkyne'] },
  { name: '1-hexyne', smiles: 'C#CCCCC', must: ['alkyne', 'terminalAlkyne', 'alkyneCH'], mustNot: ['internalAlkyne', 'nitrile'] },
  { name: '2-butyne', smiles: 'CC#CC', must: ['internalAlkyne'], mustNot: ['terminalAlkyne', 'alkyneCH'] },
  { name: '1-hexene', smiles: 'C=CCCCC', must: ['alkene', 'vinyl'], mustNot: ['cis', 'trans', 'aromaticRing'] },
  { name: 'trans-2-butene', smiles: 'C/C=C/C', must: ['trans'], mustNot: ['cis', 'vinyl'] },
  { name: 'cis-2-butene', smiles: 'C/C=C\\C', must: ['cis'], mustNot: ['trans'] },
  { name: '2-butene, geometry not given', smiles: 'CC=CC', must: ['cis', 'trans'], mustNot: ['vinyl'] },
  { name: 'cyclohexene', smiles: 'C1=CCCCC1', must: ['cis', 'cyclicAlkene'], mustNot: ['trans'] },
  { name: 'toluene', smiles: 'Cc1ccccc1', must: ['aromaticRing', 'aromaticCH', 'mono'], mustNot: ['alkene', 'ortho'] },
  { name: 'o-xylene', smiles: 'Cc1ccccc1C', must: ['ortho'], mustNot: ['meta', 'para', 'mono'] },
  { name: 'm-xylene', smiles: 'Cc1cccc(C)c1', must: ['meta'], mustNot: ['ortho', 'para'] },
  { name: 'p-xylene', smiles: 'Cc1ccc(C)cc1', must: ['para'], mustNot: ['ortho', 'meta'] },
  { name: 'mesitylene', smiles: 'Cc1cc(C)cc(C)c1', must: ['sym135'], mustNot: ['mono', 'meta'] },
  { name: 'DMSO', smiles: 'CS(C)=O', must: ['sulfoxide'], mustNot: ['carbonyl'] },
  { name: 'benzenesulfonamide', smiles: 'NS(=O)(=O)c1ccccc1', must: ['sulfonamide'], mustNot: ['amineNH', 'amide'] },
  { name: 'ethanethiol', smiles: 'CCS', must: ['thiol'], mustNot: ['alcoholOH'] },
  { name: 'carbon dioxide', smiles: 'O=C=O', must: ['co2'], mustNot: ['carbonyl', 'ketone'] },
];

let rdkit: RDKit;
let matcher: ReturnType<typeof createMatcher>;
beforeAll(async () => {
  rdkit = await init();
  matcher = createMatcher(rdkit, ENTRIES);
});
afterAll(() => matcher.dispose());

interface Shape { elements: number[]; bondOrder(a: number, b: number): number | 'aromatic' | null }

function groupsOf(smiles: string): { groups: GroupMatches } & Shape {
  const mol = parseSmiles(rdkit, smiles)!;
  try {
    type Json = { atoms: { z?: number }[]; bonds: { bo?: number; atoms: [number, number] }[]; extensions?: { aromaticBonds?: number[] }[] };
    const { molecules } = JSON.parse(mol.get_json()) as { molecules: Json[] };
    const { atoms, bonds, extensions } = molecules[0];
    // RDKit writes aromatic rings as alternating single and double bonds, and lists them apart.
    const aromatic = new Set(extensions?.[0]?.aromaticBonds ?? []);
    const bondOrder = (a: number, b: number) => {
      const index = bonds.findIndex(({ atoms: [x, y] }) => (x === a && y === b) || (x === b && y === a));
      return index < 0 ? null : aromatic.has(index) ? 'aromatic' : (bonds[index].bo ?? 1);
    };
    return { groups: matcher.match(mol), elements: atoms.map((atom) => atom.z ?? 6), bondOrder };
  } finally {
    mol.delete();
  }
}

describe('reading a structure', () => {
  it('reads SMILES, and refuses text that is not', () => {
    const mol = parseSmiles(rdkit, 'CCO');
    expect(mol?.get_num_atoms()).toBe(3);
    mol?.delete();
    expect(parseSmiles(rdkit, 'not a molecule')).toBeNull();
    expect(parseSmiles(rdkit, '   ')).toBeNull();
  });

  it('draws it as SVG', () => {
    const mol = parseSmiles(rdkit, 'CC(=O)O')!;
    const svg = drawStructure(mol, { width: 200, height: 150, highlight: [1, 2], ink: [0, 0, 0], accent: [0.9, 0.35, 0.05] });
    mol.delete();
    expect(svg).toMatch(/^<\?xml[\s\S]*<svg/);
  });
});

describe.each(MOLECULES)('$name', ({ smiles, must, mustNot }) => {
  it('contains the groups it should, and not the ones it shouldn\'t', () => {
    const { groups } = groupsOf(smiles);
    expect(must.filter((key) => !groups.has(E[key])), 'missing').toEqual([]);
    expect(mustNot.filter((key) => groups.has(E[key])), 'wrongly found').toEqual([]);
  });
});

describe('the patterns', () => {
  const SYMBOL: Record<string, number> = { C: 6, N: 7, O: 8, F: 9, S: 16, Cl: 17, Br: 35, I: 53 };
  /** The bond a label names: "C=O" gives elements [6, 8] and order 2; "O-H" gives [8] (H is not an atom here). */
  function bondOf(label: string): { elements: number[]; order: number } {
    const elements = label.split(/[-=≡]/).slice(0, 2)
      .map((part) => SYMBOL[part.match(/^(Cl|Br|[A-Z])/)?.[0] ?? ''])
      .filter((z): z is number => z !== undefined);
    return { elements, order: { '-': 1, '=': 2, '≡': 3 }[label.match(/[-=≡]/)![0]]! };
  }

  // The structure check tells alternatives (an acid's monomer and dimer bands) from separate
  // groups (two carbonyls) by the bond they land on, and double-bond geometry is read from
  // that bond, so every pattern starts with the bond's two atoms.
  it('start with the atoms of the bond the entry names', () => {
    const problems: string[] = [];
    for (const { smiles } of MOLECULES) {
      const { groups, elements, bondOrder } = groupsOf(smiles);
      for (const [id, matches] of groups) {
        const bond = bondOf(ENTRIES.find((entry) => entry.id === id)!.bond);
        for (const atoms of matches) {
          bond.elements.forEach((z, i) => { if (elements[atoms[i]] !== z) problems.push(`${id} in ${smiles}: atom ${i} is not the bond's`); });
          if (bond.elements.length === 2) {
            const order = bondOrder(atoms[0], atoms[1]);
            if (order !== bond.order && order !== 'aromatic') problems.push(`${id} in ${smiles}: atoms 0 and 1 are not joined by the bond`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('cover every entry, so every entry can be expected', () => {
    expect(ENTRIES.filter((entry) => !entry.smarts?.length).map((entry) => entry.id)).toEqual([]);
  });
});
