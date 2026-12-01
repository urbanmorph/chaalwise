import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The "Bright felt" look, checked in the built site, not the source: the tokens
 * a learner's browser receives, their contrast in both themes, the rounded
 * type and the buttons that press down. Run `pnpm build` first.
 */
const DIST = new URL('../dist/', import.meta.url).pathname;
if (!existsSync(join(DIST, 'index.html'))) throw new Error('No build found: run `pnpm build` first.');

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
const CSS = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');

/** A minifier writes #ffffff as #fff; widen it back so every value is six digits. */
const hex6 = (value: string) =>
  value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value.toLowerCase();

/** The custom properties declared in the first rule whose selector is exactly `selector`. */
function tokens(selector: string): Record<string, string> {
  const at = CSS.indexOf(`${selector}{`);
  if (at === -1) throw new Error(`no ${selector} rule in the built CSS`);
  const body = CSS.slice(at + selector.length + 1, CSS.indexOf('}', at));
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.split(/:(.*)/s).map((s) => s.trim()))
      .filter(([name]) => name?.startsWith('--'))
      .map(([name, value]) => [name, /^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/i.test(value!) ? hex6(value!) : value]),
  );
}

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const themes = {
  light: tokens(':root'),
  dark: tokens(':root[data-theme=dark]'),
};

/** [foreground, background, minimum]: 4.5:1 for text and button labels, 3:1 for the focus ring (a non-text mark). */
const PAIRS: [string, string, number][] = [
  ['--ink-2', '--paper', 4.5],
  ['--ink-2', '--card', 4.5],
  ['--on-primary', '--primary', 4.5],
  ['--accent-text', '--paper', 4.5],
  ['--accent-text', '--card', 4.5],
  ['--link', '--paper', 4.5],
  ['--link', '--card', 4.5],
  ['--pass', '--pass-wash', 4.5],
  ['--focus', '--paper', 3],
  ['--focus', '--card', 3],
];

describe.each(Object.entries(themes))('the built %s theme', (_, t) => {
  it.each(PAIRS)('%s on %s clears %s:1', (fg, bg, min) => {
    expect(t[fg], `${fg} is not in the built CSS`).toMatch(/^#[0-9a-f]{6}$/);
    expect(t[bg], `${bg} is not in the built CSS`).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(min);
  });
});

describe('bright felt', () => {
  it('uses the brighter green, with a pressed shade, in both themes', () => {
    expect(themes.light).toMatchObject({ '--primary': '#0d7a58', '--primary-deep': '#085a40', '--accent': '#ffc83d' });
    expect(themes.dark).toMatchObject({ '--primary': '#2fc493', '--primary-deep': '#1b8a66', '--accent': '#ffd25e' });
    expect(themes.light['--accent-text']).toBe('#a35d00');
  });

  it('sets type in the rounded system stack, with no font to download', () => {
    expect(themes.light['--sans']).toMatch(/^ui-rounded,\s*"SF Pro Rounded",\s*system-ui,/);
    expect(CSS).toMatch(/body\{[^}]*font-family:var\(--sans\)/);
    expect(CSS).not.toMatch(/@font-face/);
  });

  it('gives a primary button a press shadow that drops when pressed', () => {
    expect(CSS).toMatch(/\.button\.primary\{[^}]*box-shadow:0 4px 0 var\(--primary-deep\)/);
    expect(CSS).toMatch(/\.button\.primary:active[^{]*\{[^}]*translateY\(4px\)/);
  });

  it('writes the sample question’s setting in the site’s type, not an uppercase code label', () => {
    const caption = html.match(/<figure class="sample"[\s\S]*?<figcaption([^>]*)>/)?.[1] ?? '';
    expect(caption).not.toMatch(/\blabel\b/);
  });
});

describe('small labels', () => {
  it('are in the site’s own type and normal case, not uppercase monospace', () => {
    const at = CSS.search(/(^|[}\s])\.label\{/);
    expect(at).toBeGreaterThan(-1);
    const open = CSS.indexOf('{', at);
    const body = CSS.slice(open + 1, CSS.indexOf('}', open));
    expect(body).toMatch(/color:/);
    expect(body).not.toMatch(/text-transform:\s*uppercase/);
    expect(body).not.toMatch(/var\(--mono\)/);
  });
});
