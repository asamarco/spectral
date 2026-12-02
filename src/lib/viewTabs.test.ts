// @ts-ignore bun test runner module
import { expect, it } from 'bun:test';
import { TAB_PARAM, parseInputModeParam, inputModeToParam } from './viewTabs';

it('uses the "tab" query parameter', () => {
  expect(TAB_PARAM).toBe('tab');
});

it('opens the thin-film stack tab from ?tab=stack', () => {
  expect(parseInputModeParam('stack')).toBe('stack');
});

it('accepts thin-film aliases regardless of case and spacing', () => {
  expect(parseInputModeParam('Thin-Film')).toBe('stack');
  expect(parseInputModeParam(' thin-film-stack ')).toBe('stack');
});

it('keeps measured data explicit', () => {
  expect(parseInputModeParam('data')).toBe('data');
  expect(parseInputModeParam('measured')).toBe('data');
});

it('ignores unknown or missing values', () => {
  expect(parseInputModeParam(null)).toBe(null);
  expect(parseInputModeParam('')).toBe(null);
  expect(parseInputModeParam('banana')).toBe(null);
});

it('serializes modes back to URL values', () => {
  expect(inputModeToParam('stack')).toBe('stack');
  expect(inputModeToParam('data')).toBe('data');
});
