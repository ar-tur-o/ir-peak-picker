// The reference data, loaded once: the catalogue of entries and every source file.
// To add a source, add its file here (see src/data/assignments/README.md).

import entries from '../data/assignments/entries.json';
import libretexts from '../data/assignments/libretexts.json';
import openstax from '../data/assignments/openstax.json';
import { buildCatalogue, type Assignment, type CatalogueEntry, type SourceFile } from './assignments';

// JSON imports are typed loosely (strings, not the intensity and shape unions);
// tests/unit/assignment-data.test.ts checks the files match these types.
export const ENTRIES = entries as CatalogueEntry[];
export const SOURCES = [libretexts, openstax] as SourceFile[];

export const CATALOGUE: readonly Assignment[] = buildCatalogue(ENTRIES, SOURCES);

const byId = new Map(CATALOGUE.map((assignment) => [assignment.entry.id, assignment]));
export const assignmentById = (id: string): Assignment | null => byId.get(id) ?? null;
