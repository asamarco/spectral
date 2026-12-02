export type InputMode = 'data' | 'stack';

export const TAB_PARAM = 'tab';

const STACK_ALIASES = new Set([
  'stack',
  'thin-film',
  'thin-film-stack',
  'thin_film',
  'thin film',
  'thinfilm',
  'thinfilmstack',
]);

const DATA_ALIASES = new Set([
  'data',
  'measured',
  'measured-data',
  'measured_data',
  'measured data',
]);

/** Resolve a ?tab= URL value to an input mode, or null when it should be ignored. */
export function parseInputModeParam(value: string | null): InputMode | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (STACK_ALIASES.has(normalized)) return 'stack';
  if (DATA_ALIASES.has(normalized)) return 'data';
  return null;
}

/** Canonical URL value for an input mode. */
export function inputModeToParam(mode: InputMode): string {
  return mode === 'stack' ? 'stack' : 'data';
}
