# Assignment data

The reference data behind the assignment suggestions. Code lives in
`src/domain/assignments.ts`; this folder holds only data.

## Licence

Everything in this folder is licensed **CC BY-NC-SA 4.0**, not MIT like the rest of
the app, because it is adapted from sources under that licence (see each source
file's `source.license`). You may not use these files commercially, and adaptations
of them must be shared under the same licence.

## Files

- **`entries.json`** — the catalogue: *what* a band can be assigned to, with no
  numbers. One entry per identity (bond, vibration, compound class, and a qualifier
  such as "free" or "dimer"). Ids are stable: saved peaks refer to them, so an id is
  never renamed or removed. Each entry also has:
  - `parent`: the general entry this is one kind of ("aliphatic ketone" →
    "carbonyl compound"), or null. A source that only describes the parent is
    cited for the child as general.
  - `artifact`: true for bands that come from the measurement, not the sample
    (atmospheric CO₂). The structure check never expects them and never flags them.
  - `smarts`: SMARTS patterns that find the group in a structure, or null when it
    can't be told from a structure alone. Each pattern **starts with the two atoms of
    the vibrating bond**, writes atoms that may be aromatic by atomic number
    (`[#6]`, `[#7]`), and gives cis/trans with `/` and `\`. Test a new pattern by
    adding molecules to `tests/unit/chemistry.test.ts`.
- **One file per source** (`libretexts.json`, `openstax.json`): a `source` header
  (title, authors, publisher, URL, licence, date retrieved, attribution, what was
  changed) and `rows`, one per row of the source's table, each tagged with the
  catalogue `entry` it describes.

A row keeps the source's own numbers and words:

| Field | Meaning |
|---|---|
| `entry` | Catalogue id this row describes |
| `location` | Where in the source, e.g. "Section 12.7, Table 12.1" (null for a single table) |
| `bands` | `{ low, high }` in cm⁻¹, low ≤ high; a single value has low = high; `bracketed: true` if the source brackets it |
| `intensity` | The source's intensity on one scale: `w`, `w-m`, `m`, `m-s`, `s`, `variable`, or null |
| `intensityText` | The source's own word for it |
| `shape` | `sharp`, `broad` or null |
| `note` | The source's remark about the row, shown with it |
| `mappingNote` | Optional: why the row was tagged with this entry. Not shown in the app |

## Adding a source

1. Check the licence allows reuse, and that it is compatible with CC BY-NC-SA.
2. Add `<source>.json` with its header and rows, transcribed as the source gives them.
3. Tag each row with an entry. The rule: **a row may be tagged with an entry whose
   identity includes the row's**. "Aromatic ketone" goes to "conjugated ketone"
   (aromatic is one kind of conjugated); "aromatic ester" does not go to
   "α,β-unsaturated ester" (that excludes aromatic), so it gets its own entry. A row
   for a whole class ("carbonyl compound") gets a general entry of its own. Explain
   any tag that needed judgment in `mappingNote`.
4. Add new entries to `entries.json` as needed, and the file to `SOURCES` in
   `src/domain/assignment-data.ts`.
5. `npm test` checks every file: known entry ids, bands written low to high, the
   intensity scale, licence fields, and that a source's bands for an entry overlap
   the other sources' (a likely wrong tag if not).
