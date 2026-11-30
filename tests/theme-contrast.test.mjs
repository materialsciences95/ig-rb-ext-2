// Every color a theme sets text in is readable on its panel: WCAG AA's 4.5:1 for small text
// (the panel's text is 11 to 13 px).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/context/ThemeContext.tsx'], bundle: true, write: false, platform: 'node', format: 'esm', alias: { react: 'preact/compat' } });
const { themes, pageTheme } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const rgb = color => color.startsWith('#') ? [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) : color.match(/[\d.]+/g).slice(0, 3).map(Number);
const luminance = color => rgb(color).map(value => value / 255)
  .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, at) => sum + value * [0.2126, 0.7152, 0.0722][at], 0);
const contrast = (one, other) => {
  const [lighter, darker] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
};

const TEXT = ['textPrimary', 'textSecondary', 'textMuted', 'buttonText', 'closeBtnText', 'successColor', 'dangerColor', 'warningColor', 'infoColor'];

test('every text color of every theme keeps 4.5:1 on its panel', () => {
  assert.ok(Object.keys(themes).length >= 14, 'the themes are read');
  for (const [name, colors] of Object.entries(themes)) {
    for (const key of TEXT) {
      const ratio = contrast(colors[key], colors.panelBg);
      assert.ok(ratio >= 4.5, `${name}: ${key} ${colors[key]} is ${ratio.toFixed(2)}:1 on ${colors.panelBg}`);
    }
  }
});

test('a hovered control\'s text keeps 4.5:1 on the theme\'s ink', () => {
  for (const [name, colors] of Object.entries(themes)) {
    const ratio = contrast(colors.hoverFg, colors.hoverBg);
    assert.ok(ratio >= 4.5, `${name}: ${colors.hoverFg} on ${colors.hoverBg} is ${ratio.toFixed(2)}:1`);
  }
});

// The ink is the keyboard focus fill and the color of the panels' names and the menus' headings:
// WCAG 1.4.11 asks 3:1 for a focus indicator (deep review 4.101.0, D3: rose's was 1.83:1).
test('every theme\'s ink keeps 3:1 on its panel', () => {
  for (const [name, colors] of Object.entries(themes)) {
    const ratio = contrast(colors.hoverBg, colors.panelBg);
    assert.ok(ratio >= 3, `${name}: the ink ${colors.hoverBg} is ${ratio.toFixed(2)}:1 on ${colors.panelBg}`);
  }
});

test('each theme has an ink of its own', () => {
  const inks = Object.values(themes).map(colors => colors.hoverBg.toLowerCase());
  assert.equal(new Set(inks).size, inks.length, `two themes share an ink: ${inks.join(' ')}`);
});

// The page theme is made from colors a page chooses: whatever they are, it stays readable.
const LOOKS = {
  'a light page': { bg: [255, 255, 255], fg: [34, 34, 34], accent: [0, 102, 204], font: 'Georgia, serif' },
  'a dark page': { bg: [16, 24, 32], fg: [232, 232, 232], accent: [255, 122, 0], font: 'Inter' },
  'text the color of its background': { bg: [200, 200, 200], fg: [200, 200, 200], accent: [205, 205, 205], font: '' },
  'links the color of its background': { bg: [10, 10, 60], fg: [240, 240, 255], accent: [12, 12, 70], font: 'x' },
  'a mid grey page': { bg: [128, 128, 128], fg: [120, 120, 120], accent: [130, 120, 128], font: 'x' },
  'a loud page': { bg: [255, 0, 255], fg: [0, 255, 0], accent: [255, 255, 0], font: 'x' },
};

test('the page theme keeps its text 4.5:1 and its ink 3:1 on any page', () => {
  for (const [name, look] of Object.entries(LOOKS)) {
    const colors = pageTheme(look);
    for (const key of TEXT) {
      const ratio = contrast(colors[key], colors.panelBg);
      assert.ok(ratio >= 4.5, `${name}: ${key} ${colors[key]} is ${ratio.toFixed(2)}:1 on ${colors.panelBg}`);
    }
    assert.ok(contrast(colors.hoverBg, colors.panelBg) >= 3, `${name}: the ink ${colors.hoverBg} on ${colors.panelBg}`);
    assert.ok(contrast(colors.hoverFg, colors.hoverBg) >= 4.5, `${name}: ${colors.hoverFg} on the ink ${colors.hoverBg}`);
  }
});

test('the page theme is the page: its background as the surface, its link color as the ink', () => {
  const colors = pageTheme(LOOKS['a dark page']);
  assert.equal(colors.scheme, 'dark');
  assert.equal(colors.panelBg, 'rgba(16, 24, 32, 0.8)');
  assert.equal(colors.textPrimary, 'rgb(232, 232, 232)');
  assert.equal(colors.hoverBg, 'rgb(255, 122, 0)');
  assert.equal(pageTheme(LOOKS['a light page']).scheme, 'light');
  // Links with no color of their own: a hot ink instead.
  assert.equal(pageTheme({ ...LOOKS['a light page'], accent: [40, 40, 40] }).hoverBg, 'rgb(0, 47, 167)');
});
