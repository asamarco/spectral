import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { rgbHex, rgbToTargetLab, targetLabToRgb, type Triplet } from '@/lib/colorDifference';
import { optimizeStack, type OptimizerRequest, type OptimizerResult, type ThicknessBound } from '@/lib/stackOptimizer';

interface Props {
  request: Omit<OptimizerRequest, 'target' | 'bounds'>;
  layerIds: number[];
  layerNames: string[];
  onApply: (thicknesses: number[]) => void;
}
export function StackOptimizerPanel({ request, layerIds, layerNames, onApply }: Props) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Triplet>(() => rgbToTargetLab([120, 100, 160]));
  const [hexInput, setHexInput] = useState('#7864a0');
  const [bounds, setBounds] = useState<Record<number, ThicknessBound>>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ evaluations: 0, score: Infinity });
  const [result, setResult] = useState<OptimizerResult | null>(null);
  const [original, setOriginal] = useState<number[] | null>(null);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const rgbPreview = targetLabToRgb(target);
  const targetHex = rgbHex(rgbPreview.rgb);
  const currentDs = request.layers.map(l => l.thickness);
  const contextKey = JSON.stringify([request.ambient, request.substrate, request.layers.map(l => l.material), layerIds, request.angles, request.polarization, request.illuminant, request.observer]);
  useEffect(() => {
    controller.current?.abort(); setResult(null); setOriginal(null); setApplied(false);
    return () => controller.current?.abort();
  }, [contextKey, request.materials]);
  const getBound = (id: number, index: number): ThicknessBound => bounds[id] ?? { enabled: true, min: 0, max: Math.max(500, request.layers[index].thickness) };
  const updateBound = (id: number, index: number, patch: Partial<ThicknessBound>) => {
    setBounds(old => ({ ...old, [id]: { ...getBound(id, index), ...patch } })); setResult(null); setApplied(false); setOriginal(null);
  };
  const changeTarget = (lab: Triplet, hex?: string) => {
    setTarget(lab); setHexInput(hex ?? rgbHex(targetLabToRgb(lab).rgb)); setResult(null); setApplied(false); setOriginal(null);
  };
  const run = async () => {
    const abort = new AbortController(); controller.current = abort;
    setRunning(true); setError(''); setResult(null); setApplied(false); setProgress({ evaluations: 0, score: Infinity });
    const snapshot = [...currentDs];
    try {
      const answer = await optimizeStack({ ...request, target, bounds: layerIds.map(getBound) }, {
        signal: abort.signal, onProgress: (evaluations, score) => setProgress({ evaluations, score }),
      });
      if (!abort.signal.aborted) { setResult(answer); setOriginal(snapshot); }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setError('Optimization cancelled. Your thicknesses are unchanged.');
      else setError(e instanceof Error ? e.message : 'Optimization failed.');
    } finally { setRunning(false); }
  };
  const unchanged = original && JSON.stringify(currentDs) === JSON.stringify(applied ? result?.thicknesses : original);
  const invalidHex = !/^#[0-9a-f]{6}$/i.test(hexInput);
  return (
    <section className="rounded-md border bg-muted/20 p-3 space-y-3" aria-label="Target color optimization">
      <Button variant="ghost" className="h-auto p-0 font-medium" aria-expanded={open} onClick={() => setOpen(!open)}>Target color optimization</Button>
      {open && <>
        <p className="text-xs text-muted-foreground">Adjust selected layer thicknesses to match a target. {request.angles.length > 1 ? `RMS ΔE₀₀ over ${request.angles.length} selected angles.` : `ΔE₀₀ at ${request.angles[0] ?? '—'}°.`}</p>
        <fieldset disabled={running} className="min-w-0 space-y-3">
          <div className="flex gap-3 items-end">
            <div className="space-y-1"><Label htmlFor="target-picker" className="text-xs">Color picker</Label><Input id="target-picker" type="color" value={targetHex} className="w-14 h-9 p-1" onChange={e => { const h = e.target.value; changeTarget(rgbToTargetLab([1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as Triplet), h); }} /></div>
            <div className="flex-1 space-y-1"><Label htmlFor="target-hex" className="text-xs">Target Hex (sRGB)</Label><Input id="target-hex" value={hexInput} maxLength={7} aria-invalid={invalidHex} className="h-9 font-mono" onChange={e => { const h = e.target.value; setHexInput(h); setResult(null); setApplied(false); setOriginal(null); if (/^#[0-9a-f]{6}$/i.test(h)) changeTarget(rgbToTargetLab([1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as Triplet), h); }} /></div>
          </div>
          {invalidHex && <p className="text-xs text-destructive">Enter a six-digit Hex color, including #.</p>}
          <div className="grid grid-cols-3 gap-2">
            {(['R', 'G', 'B'] as const).map((label, i) => <div key={label} className="space-y-1"><Label htmlFor={`target-${label}`} className="text-xs">{label}</Label><Input id={`target-${label}`} type="number" min={0} max={255} value={rgbPreview.rgb[i]} className="h-8" onChange={e => { const rgb = [...rgbPreview.rgb] as Triplet; rgb[i] = Math.max(0, Math.min(255, Number(e.target.value))); changeTarget(rgbToTargetLab(rgb)); }} /></div>)}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['L*', 'a*', 'b*'] as const).map((label, i) => <div key={label} className="space-y-1"><Label htmlFor={`target-lab-${i}`} className="text-xs">Target {label}</Label><Input id={`target-lab-${i}`} type="number" step="0.1" min={i === 0 ? 0 : undefined} max={i === 0 ? 100 : undefined} value={Number(target[i].toFixed(3))} className="h-8" onChange={e => { const lab = [...target] as Triplet; lab[i] = Number(e.target.value); changeTarget(lab); }} /></div>)}
          </div>
          <p className="text-xs text-muted-foreground">Lab is relative to the selected illuminant and observer. sRGB targets use the same white adaptation as the color preview. Matching uses unclipped Lab, independent of the gamma display setting.</p>
          {rgbPreview.clipped && <p className="text-xs text-muted-foreground">This Lab target is outside sRGB; its preview is clipped, but optimization uses the entered Lab coordinates.</p>}
          <div className="space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 text-xs text-muted-foreground"><span>Optimize layer</span><span>Min (nm)</span><span>Max (nm)</span></div>
            {layerIds.map((id, i) => { const b = getBound(id, i); return <div key={id} className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 items-center">
              <div className="flex items-center gap-2 min-w-0"><Checkbox id={`opt-layer-${id}`} checked={b.enabled} onCheckedChange={v => updateBound(id, i, { enabled: v === true })} /><Label htmlFor={`opt-layer-${id}`} className="text-xs truncate">{i + 1}. {layerNames[i]}</Label></div>
              <Input type="number" min={0} step={1} value={b.min} disabled={!b.enabled} aria-label={`Layer ${i + 1} minimum thickness`} className="h-8" onChange={e => updateBound(id, i, { min: Number(e.target.value) })} />
              <Input type="number" min={0} step={1} value={b.max} disabled={!b.enabled} aria-label={`Layer ${i + 1} maximum thickness`} className="h-8" onChange={e => updateBound(id, i, { max: Number(e.target.value) })} />
            </div>; })}
          </div>
          <Button className="w-full" disabled={running || invalidHex || !layerIds.some((id, i) => getBound(id, i).enabled)} onClick={run}>Optimize thicknesses</Button>
        </fieldset>
        {running && <div className="space-y-2"><p role="status" className="text-xs">Searching: {progress.evaluations} evaluations{Number.isFinite(progress.score) ? ` · best ${progress.score.toFixed(3)} ΔE₀₀` : ''}</p><Button variant="outline" size="sm" onClick={() => controller.current?.abort()}>Cancel optimization</Button></div>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {result && <div className="space-y-3" data-testid="optimization-result">
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-xs mb-1">Target</p><div className="h-14 rounded border" style={{ backgroundColor: targetHex }} /><p className="text-xs font-mono mt-1">{targetHex}</p></div>
            <div><p className="text-xs mb-1">Achieved{result.colors.length > 1 ? ' by angle' : ''}</p><div className="h-14 rounded border overflow-hidden flex">{result.colors.map(c => <div key={c.angle} className="flex-1" style={{ backgroundColor: c.hex }} title={`${c.angle}°: ${c.hex}, ΔE₀₀ ${c.deltaE.toFixed(3)}`} />)}</div><p className="text-xs mt-1">Standard sRGB preview</p></div>
          </div>
          <p role="status" className="text-sm font-medium">{result.colors.length > 1 ? 'RMS ' : ''}ΔE₀₀: {result.score.toFixed(3)}{result.colors.length > 1 ? ` · max: ${result.maxError.toFixed(3)}` : ''}</p>
          <p className="text-xs text-muted-foreground">Initial: {result.initialScore.toFixed(3)} · {result.evaluations} evaluations · {(result.elapsedMs / 1000).toFixed(1)} s. Best found within the search budget; an exact match is not guaranteed.</p>
          {result.colors.length > 1 && <div className="text-xs grid grid-cols-2 gap-x-2">{result.colors.map(c => <span key={c.angle}>{c.angle}°: ΔE₀₀ {c.deltaE.toFixed(3)}</span>)}</div>}
          <p className="text-xs font-mono">Thicknesses: {result.thicknesses.map(d => d.toFixed(3)).join(' / ')} nm</p>
          {!unchanged && <p className="text-xs text-muted-foreground">The stack changed. Optimize again before applying or reverting.</p>}
          <div className="flex gap-2"><Button size="sm" disabled={applied || !unchanged} onClick={() => { setApplied(true); onApply(result.thicknesses); }}>Apply solution</Button><Button size="sm" variant="outline" disabled={!applied || !unchanged} onClick={() => { setApplied(false); onApply(original!); }}>Revert thicknesses</Button></div>
        </div>}
      </>}
    </section>
  );
}
