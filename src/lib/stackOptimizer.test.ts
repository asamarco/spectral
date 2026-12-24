// @ts-ignore bun test runner module
import { describe, expect, it } from 'bun:test';
import { deltaE2000, rmsDeltaE, rgbToTargetLab, targetLabToRgb } from './colorDifference';
import { optimizeStack, type OptimizerRequest } from './stackOptimizer';
import { MATERIALS, reflectanceSpectrum } from './tmm';
import { createSpectrumColorEvaluator, convertSpectrumToColor } from './spectralConversion';

const targetAt = (d: number) => createSpectrumColorEvaluator('D65', '2')(
  reflectanceSpectrum('Air', [{ material: 'Al2O3', thickness: d }], 'Si').map(p => p.R)).lab;
const request = (): OptimizerRequest => ({ ambient: 'Air', substrate: 'Si', layers: [{ material: 'Al2O3', thickness: 25 }],
  materials: MATERIALS, angles: [0], polarization: 'unpolarized', illuminant: 'D65', observer: '2',
  target: targetAt(147), bounds: [{ enabled: true, min: 0, max: 300 }] });
describe('color optimization', () => {
  it('CIEDE2000 agrees with published Sharma reference pairs', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(2.8615, 4);
    expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 4);
    expect(deltaE2000([25, 12, -4], [25, 12, -4])).toBe(0);
  });
  it('sweep objective uses RMS, not arithmetic mean', () => {
    expect(rmsDeltaE([0, 3, 4])).toBeCloseTo(Math.sqrt(25 / 3), 10);
    expect(rmsDeltaE([3])).toBe(3);
  });
  it('RGB targets round trip without changing gamma-encoded sRGB', () => {
    expect(targetLabToRgb(rgbToTargetLab([80, 120, 200])).rgb).toEqual([80, 120, 200]);
  });
  it('precomputed Lab matches displayed spectral conversion for both observers', () => {
    for (const observer of ['2', '10'] as const) {
      const spectrum = reflectanceSpectrum('Air', [{ material: 'Al2O3', thickness: 147 }], 'Si');
      const fast = createSpectrumColorEvaluator('A', observer)(spectrum.map(p => p.R), true);
      const displayed = convertSpectrumToColor(spectrum.map(p => ({ wavelength: p.wavelength, intensity: p.R })), undefined, 'A', observer)!;
      fast.lab.forEach((v, i) => expect(v).toBeCloseTo(displayed.lab[i], 10));
      expect(fast.hex).toBe(displayed.hex);
    }
  });
  it('recovers a reachable single-angle target within layer bounds', async () => {
    const result = await optimizeStack(request());
    expect(result.score).toBeLessThan(.02);
    expect(result.score).toBeLessThan(result.initialScore);
    expect(result.thicknesses[0]).toBeGreaterThanOrEqual(0);
    expect(result.thicknesses[0]).toBeLessThanOrEqual(300);
  });
  it('multi-layer search preserves a locked thickness and reports RMS over every angle', async () => {
    const req = request();
    req.layers.push({ material: 'SiO2', thickness: 73 }, { material: 'TiO2', thickness: 42 });
    req.bounds.push({ enabled: false, min: 0, max: 300 }, { enabled: true, min: 20, max: 100 });
    req.angles = [0, 15, 30]; req.maxEvaluations = 400;
    const result = await optimizeStack(req);
    expect(result.thicknesses[1]).toBe(73);
    expect(result.thicknesses[2]).toBeGreaterThanOrEqual(20);
    expect(result.thicknesses[2]).toBeLessThanOrEqual(100);
    expect(result.colors.map(c => c.angle)).toEqual(req.angles);
    expect(result.score).toBeCloseTo(rmsDeltaE(result.colors.map(c => c.deltaE)), 10);
    expect(result.maxError).toBe(Math.max(...result.colors.map(c => c.deltaE)));
    expect(result.evaluations).toBeLessThanOrEqual(400);
  });
  it('rejects an all-locked stack and accepts a black Lab target', async () => {
    const req = request(); req.bounds[0].enabled = false;
    await expect(optimizeStack(req)).rejects.toThrow('at least one layer');
    req.bounds[0].enabled = true; req.target = [0, 0, 0]; req.maxEvaluations = 150;
    const result = await optimizeStack(req);
    expect(Number.isFinite(result.score)).toBe(true);
    expect(result.evaluations).toBeLessThanOrEqual(150);
  });
  it('rejects invalid bounds and empty angle sweeps', async () => {
    const req = request(); req.bounds[0].max = -1;
    await expect(optimizeStack(req)).rejects.toThrow('maximum thickness');
    req.angles = [];
    await expect(optimizeStack(req)).rejects.toThrow('valid angle');
  });
  it('cancel stops the search without returning a solution', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(optimizeStack(request(), { signal: controller.signal })).rejects.toThrow('cancelled');
  });
});
