// Read-only catalog comparison, disposable postgres only.
import { beforeAll, expect, test } from 'vitest';
import { compareModuleEvidence, moduleSchemaReference } from './manual-module-reference.mjs';
let reference;
beforeAll(async () => { reference = await moduleSchemaReference(); }, 30000);

test('all seven checked-in migrations produce exact canonical table evidence and immutable checksums', () => {
  expect(reference).toHaveLength(7);
  for (const row of reference) {
    expect(row.definition.columns.length).toBeGreaterThan(0);
    expect(row.checksum).toMatch(/^[a-f0-9]{64}$/);
  }
  expect(compareModuleEvidence(reference, reference).map(x => x.classification)).toEqual(Array(7).fill('EXACT_DEFINITION'));
});
test('absence is distinct from missing or duplicated evidence; no drift can be treated as exact', () => {
  const data = structuredClone(reference);
  data[0].definition = null;
  data.push(structuredClone(data[1]));
  data.splice(2,1);
  const results = compareModuleEvidence(reference,data);
  expect(results.slice(0,3).map(x=>x.classification)).toEqual(['ABSENT','REVIEW','REVIEW']);
  expect(results.slice(3).every(x=>x.classification==='EXACT_DEFINITION')).toBe(true);
});
test('wrong constraints, column defaults, indexes, triggers or RLS are rejected independently', () => {
  const data = structuredClone(reference);
  const d = data[0].definition;
  d.constraints = [];
  d.columns[0].default = "'incorrect'";
  d.indexes = [];
  d.triggers = ['unexpected'];
  d.rls = !d.rls;
  const result = compareModuleEvidence(reference,data)[0];
  expect(result.classification).toBe('REVIEW');
  expect(result.differences.sort()).toEqual(['columns','constraints','indexes','rls','triggers']);
});
