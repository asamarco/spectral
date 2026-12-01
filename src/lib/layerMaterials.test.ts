// @ts-ignore bun test runner module
import { expect, test } from 'bun:test';
import { resolveLayerMaterials, type EditableLayer } from './layerMaterials';
import { MATERIALS, reflectanceSpectrum } from './tmm';
import { editableDefinition } from './opticalMaterials';

test('editing one repeated layer leaves the other layer and catalog unchanged', () => {
  const layers: EditableLayer[] = [
    { material: 'SiO2', thickness: 100, customDefinition: { model: 'cauchy', coefficients: [2, 0, 0] } },
    { material: 'SiO2', thickness: 100 },
  ];
  const resolved = resolveLayerMaterials(layers, MATERIALS);
  expect(resolved.materials[resolved.layers[0].material].nk(550).re).toBe(2);
  expect(resolved.layers[1].material).toBe('SiO2');
  expect(MATERIALS.SiO2.nk(550).re).toBeCloseTo(1.4602, 4);
  expect(layers[0].material).toBe('SiO2');
});

test('serialized presets preserve local equations and reproduce the spectrum', () => {
  const layers: EditableLayer[] = [{ material: 'Glass', thickness: 150, customDefinition: { model: 'cauchy', coefficients: [1.7, 0.003, 0] } }];
  const original = resolveLayerMaterials(layers, MATERIALS);
  const restored = resolveLayerMaterials(JSON.parse(JSON.stringify(layers)), MATERIALS);
  expect(restored.materials[restored.layers[0].material].nk(550).re).toBeCloseTo(1.709917, 6);
  expect(reflectanceSpectrum('Air', restored.layers, 'Si', 0, 'unpolarized', 380, 780, 5, restored.materials)).toEqual(reflectanceSpectrum('Air', original.layers, 'Si', 0, 'unpolarized', 380, 780, 5, original.materials));
});

test('reverting removes the override and returns the catalog material', () => {
  const resolved = resolveLayerMaterials([{ material: 'SiO2', thickness: 100 }], MATERIALS);
  expect(resolved.layers[0].material).toBe('SiO2');
  expect(Object.keys(resolved.materials)).toEqual(Object.keys(MATERIALS));
});

test('editor opens dielectric equations and absorbing material tables', () => {
  expect(editableDefinition('SiO2', MATERIALS.SiO2)).toEqual({ model: 'cauchy', coefficients: [1.4485, 0.00354, 0] });
  expect(editableDefinition('Glass', MATERIALS.Glass).model).toBe('sellmeier');
  const table = editableDefinition('Cu', MATERIALS.Cu);
  if (table.model !== 'table') throw new Error('Expected table');
  expect(table.rows[0]).toEqual([380, MATERIALS.Cu.nk(380).re, MATERIALS.Cu.nk(380).im]);
  expect(table.rows[table.rows.length - 1]?.[0]).toBe(780);
});
