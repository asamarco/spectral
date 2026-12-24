import { deltaE2000, rmsDeltaE, type Triplet } from './colorDifference';
import { createSpectrumColorEvaluator, type IlluminantType, type ObserverType } from './spectralConversion';
import { reflectanceSpectrum, type Layer, type Polarization } from './tmm';
import type { MaterialRegistry } from './opticalMaterials';

export interface ThicknessBound { enabled: boolean; min: number; max: number }
export interface OptimizerRequest {
  ambient: string; substrate: string; layers: Layer[]; materials: MaterialRegistry;
  angles: number[]; polarization: Polarization; illuminant: IlluminantType; observer: ObserverType;
  target: Triplet; bounds: ThicknessBound[];
  maxEvaluations?: number; timeBudgetMs?: number;
}
export interface OptimizerResult {
  thicknesses: number[]; score: number; initialScore: number; maxError: number; evaluations: number;
  colors: { angle: number; hex: string; deltaE: number }[]; elapsedMs: number;
}
export interface RunControls { signal?: AbortSignal; onProgress?: (evaluations: number, best: number) => void }

/** Bounded global search + local simplex refinement. Yield frequently so Cancel and UI remain usable. */
export async function optimizeStack(req: OptimizerRequest, controls: RunControls = {}): Promise<OptimizerResult> {
  const start = Date.now();
  if (!req.angles.length || req.angles.some(a => !Number.isFinite(a) || a < 0 || a >= 90)) throw new Error('Set a valid angle or angle range.');
  if (req.target.some(v => !Number.isFinite(v)) || req.target[0] < 0 || req.target[0] > 100) throw new Error('Enter a valid target color (L* from 0 to 100).');
  if (req.bounds.length !== req.layers.length) throw new Error('Missing layer bounds.');
  const free: number[] = [];
  req.bounds.forEach((b, i) => {
    if (!b.enabled) return;
    if (!Number.isFinite(b.min) || !Number.isFinite(b.max) || b.min < 0 || b.max <= b.min) throw new Error(`Layer ${i + 1}: maximum thickness must exceed minimum, both non-negative.`);
    free.push(i);
  });
  if (!free.length) throw new Error('Select at least one layer to optimize.');
  const budget = req.maxEvaluations ?? 6000, timeBudget = req.timeBudgetMs ?? 8000;
  const color = createSpectrumColorEvaluator(req.illuminant, req.observer);
  const cached: MaterialRegistry = {};
  for (const key of new Set([req.ambient, req.substrate, ...req.layers.map(l => l.material)])) {
    const material = req.materials[key];
    if (!material) throw new Error(`Unknown material: ${key}`);
    const table = new Map(Array.from({ length: 81 }, (_, i) => { const w = 380 + 5 * i; return [w, material.nk(w)] as const; }));
    cached[key] = { name: material.name, nk: w => table.get(w)! };
  }
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const thicknesses = (x: number[]) => req.layers.map((l, i) => {
    const j = free.indexOf(i), b = req.bounds[i];
    return j < 0 ? l.thickness : b.min + clamp(x[j]) * (b.max - b.min);
  });
  const errorsFor = (ds: number[], preview = false) => {
    const layers = req.layers.map((l, i) => ({ ...l, thickness: ds[i] }));
    return req.angles.map(angle => {
      const values = reflectanceSpectrum(req.ambient, layers, req.substrate, angle, req.polarization, 380, 780, 5, cached).map(p => p.R);
      const c = color(values, preview);
      return { angle, hex: c.hex, deltaE: deltaE2000(req.target, c.lab) };
    });
  };
  let evaluations = 0;
  let bestX = free.map(i => clamp((req.layers[i].thickness - req.bounds[i].min) / (req.bounds[i].max - req.bounds[i].min)));
  let bestScore = Infinity;
  const initialScore = rmsDeltaE(errorsFor(req.layers.map(l => l.thickness)).map(c => c.deltaE));
  const evaluate = (x: number[]) => {
    if (evaluations >= budget) return Infinity;
    const score = rmsDeltaE(errorsFor(thicknesses(x)).map(c => c.deltaE));
    evaluations++;
    if (Number.isFinite(score) && score < bestScore) { bestScore = score; bestX = x.map(clamp); }
    return Number.isFinite(score) ? score : Infinity;
  };
  const done = () => evaluations >= budget || Date.now() - start >= timeBudget || bestScore < 1e-5;
  const globalDone = () => done() || evaluations >= budget * .75 || Date.now() - start >= timeBudget * .75;
  const checkpoint = async () => {
    if (evaluations % 20 === 0) {
      controls.onProgress?.(evaluations, bestScore);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (controls.signal?.aborted) throw new DOMException('Optimization cancelled.', 'AbortError');
  };
  await checkpoint();
  evaluate(bestX);
  // Reproducible random sequence; a run is independent of unrelated UI randomness.
  let seed = 123456789;
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  if (free.length === 1) {
    for (let i = 0; i <= 400 && !globalDone(); i++) { evaluate([i / 400]); await checkpoint(); }
  } else {
    const count = Math.max(24, 10 * free.length);
    const population = Array.from({ length: count }, (_, i) => i === 0 ? [...bestX] : free.map(() => random()));
    const scores: number[] = [];
    for (const x of population) { scores.push(evaluate(x)); await checkpoint(); }
    for (let gen = 0; gen < 90 && !globalDone(); gen++) {
      for (let i = 0; i < count && !globalDone(); i++) {
        const indices: number[] = [];
        while (indices.length < 3) { const j = Math.floor(random() * count); if (j !== i && !indices.includes(j)) indices.push(j); }
        const [a, b, c] = indices.map(j => population[j]);
        const forced = Math.floor(random() * free.length);
        const trial = population[i].map((v, j) => j === forced || random() < .85 ? clamp(a[j] + .7 * (b[j] - c[j])) : v);
        const score = evaluate(trial);
        if (score < scores[i]) { population[i] = trial; scores[i] = score; }
        await checkpoint();
      }
    }
  }
  // Bounded Nelder–Mead polish on normalized thicknesses.
  const n = free.length;
  const simplex = [bestX, ...free.map((_, i) => bestX.map((v, j) => j === i ? clamp(v + (v > .95 ? -.025 : .025)) : v))]
    .map(x => ({ x: [...x], score: evaluate(x) }));
  for (let iter = 0; iter < 250 && !done(); iter++) {
    simplex.sort((a, b) => a.score - b.score);
    if (Math.max(...simplex.slice(1).map(p => Math.max(...p.x.map((v, j) => Math.abs(v - simplex[0].x[j]))))) < 1e-7) break;
    const centroid = free.map((_, j) => simplex.slice(0, n).reduce((s, p) => s + p.x[j], 0) / n);
    const worst = simplex[n];
    const make = (factor: number) => centroid.map((v, j) => clamp(v + factor * (v - worst.x[j])));
    const rx = make(1), rs = evaluate(rx);
    if (rs < simplex[0].score) {
      const ex = make(2), es = evaluate(ex);
      simplex[n] = es < rs ? { x: ex, score: es } : { x: rx, score: rs };
    } else if (rs < simplex[n - 1].score) simplex[n] = { x: rx, score: rs };
    else {
      const cx = make(rs < worst.score ? .5 : -.5), cs = evaluate(cx);
      if (cs < Math.min(rs, worst.score)) simplex[n] = { x: cx, score: cs };
      else for (let i = 1; i <= n; i++) {
        const x = simplex[i].x.map((v, j) => (v + simplex[0].x[j]) / 2);
        simplex[i] = { x, score: evaluate(x) };
      }
    }
    // Yield even when a simplex iteration performed several evaluations.
    controls.onProgress?.(evaluations, bestScore);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    if (controls.signal?.aborted) throw new DOMException('Optimization cancelled.', 'AbortError');
  }
  if (controls.signal?.aborted) throw new DOMException('Optimization cancelled.', 'AbortError');
  const ds = thicknesses(bestX), colors = errorsFor(ds, true);
  return { thicknesses: ds, score: rmsDeltaE(colors.map(c => c.deltaE)), initialScore,
    maxError: Math.max(...colors.map(c => c.deltaE)), colors, evaluations, elapsedMs: Date.now() - start };
}
