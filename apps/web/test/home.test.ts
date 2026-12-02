import { SKILL_IDS } from '@chaalwise/core/skills';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HERO, pieceImages } from '../src/lib/diagram';
import { PROFILE_SKILLS } from '../src/lib/profile-skills';
import { PROMISE } from '../src/lib/promise';
import { bestIn, TRACKS } from '../src/lib/skill-tracks';
import { fromFen, legal, play } from '@chaalwise/teach/position';
import { corpus, frontmatter } from './content';

const dist = (file: string) => readFileSync(new URL(`../dist/${file}`, import.meta.url), 'utf8');

describe('the skill map', () => {
  it('covers every skill track once, each with its everyday payoff', () => {
    expect(TRACKS.map((t) => t.id).sort()).toEqual([...SKILL_IDS].sort());
    for (const t of TRACKS) expect(t.inLife.length).toBeGreaterThan(20);
  });

  it('lists the skills chess trains now first', () => {
    const now = TRACKS.map((t) => t.chess > 0);
    expect(now.indexOf(false)).toBeGreaterThan(0);
    expect(now.slice(now.indexOf(false))).not.toContain(true);
  });

  it('offers only skills with practice behind them: every one is measured now', () => {
    expect(PROFILE_SKILLS.filter((s) => s.later)).toEqual([]);
  });

  it('files each skill under the game that trains it best', () => {
    const where = (game: string) => TRACKS.filter((t) => bestIn(t) === game).map((t) => t.id);
    expect(where('chess')).toEqual(['think-ahead', 'calculate', 'plan-long']);
    expect(where('poker')).toEqual(['size-risk', 'composure', 'weigh-odds', 'read-hidden', 'bluff']);
    expect(where('labs')).toEqual(['cooperate', 'unpredictable', 'value']);
  });
});

describe('the hero diagram', () => {
  it('is a legal position where the arrowed move is legal and gives check, forking king and rook', () => {
    const pos = fromFen(HERO.fen);
    expect(legal(pos, HERO.move)).toBeDefined();
    expect(play(pos, HERO.move).isCheck()).toBe(true);
  });

  it('crops to the top ranks, where the fork is: the move and both pieces it attacks stay in view', () => {
    expect(HERO.rows).toBeLessThan(8);
    for (const square of [HERO.move.slice(0, 2), HERO.move.slice(2, 4), ...HERO.attacked])
      expect(Number(square[1]), square).toBeGreaterThan(8 - HERO.rows);
  });

  it('draws pieces from the board’s own piece set', () => {
    const images = pieceImages();
    expect(images['white-knight']).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(Object.keys(images)).toHaveLength(12);
  });
});

describe('the built home page', () => {
  const html = dist('index.html');

  it('sells skills first: one map row per skill, each linking to its course', () => {
    const rows = [...html.matchAll(/data-track="([a-z-]+)"/g)].map((m) => m[1]);
    expect(rows.sort()).toEqual([...SKILL_IDS].sort());
    for (const id of SKILL_IDS) expect(html, id).toContain(`href="/skills/${id}/"`);
  });

  it('draws the chess diagram with no script', () => {
    const figure = html.match(/<figure class="idea-board[\s\S]*?<\/figure>/)![0];
    expect(figure).not.toContain('<script');
    expect(figure).toContain(`viewBox="0 0 8 ${HERO.rows}"`);
    expect(figure.match(/<use /g)).toHaveLength(HERO.pieces);
    // Each piece image once, however many times it is used: in view, Black's king, rook and pawns, and White's knight.
    expect(figure.match(/<image /g)).toHaveLength(4);
  });

  it('plays the knight’s move once in CSS, and shows the move made at once for readers who ask for less motion', () => {
    const figure = html.match(/<figure class="idea-board[\s\S]*?<\/figure>/)![0];
    // The knight is the one piece that moves.
    expect(figure.match(/<use [^>]*class="mover"/g)).toHaveLength(1);
    const css = [
      ...[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!),
      ...[...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)"/g)].map((m) => dist(m[1]!)),
    ].join('\n');
    expect(css).toMatch(/@keyframes [\w-]+/);
    const reduced = css.match(/@media \(prefers-reduced-motion: ?reduce\)\s*\{([^{}]*\{[^{}]*\})+\s*\}/g) ?? [];
    expect(reduced.some((rule) => /\.mover/.test(rule) && /animation:\s*none/.test(rule))).toBe(true);
  });

  it('deals the poker cards once, after the knight’s move, and shows them dealt at once for readers who ask for less motion', () => {
    const css = [
      ...[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!),
      ...[...html.matchAll(/<link rel="stylesheet" href="\/([^"]+\.css)"/g)].map((m) => dist(m[1]!)),
    ].join('\n');
    const deal = css.match(/\.hands[^{}]*\.playing-card[^{}]*\{[^}]*animation:([^;}]*)[^}]*\}/);
    expect(deal, 'a dealing animation on the hero cards').not.toBeNull();
    // A minifier may reorder the shorthand: the name is the word with keyframes of its own.
    const name = deal![1]!
      .split(/\s+/)
      .find((word) => css.includes(`@keyframes ${word}{`) || css.includes(`@keyframes ${word} {`));
    expect(name, 'keyframes for the dealing animation').toBeDefined();
    // Once only, and moving nothing but the cards themselves.
    const frames = css.match(new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?\\})\\s*\\}`))![1]!;
    expect(frames).not.toMatch(/(?:width|height|margin|top|left)\s*:/);
    expect(deal![0]).not.toMatch(/infinite/);
    const reduced = css.match(/@media \(prefers-reduced-motion: ?reduce\)\s*\{([^{}]*\{[^{}]*\})+\s*\}/g) ?? [];
    expect(reduced.some((rule) => /\.playing-card/.test(rule) && /animation:\s*none/.test(rule))).toBe(true);
  });

  it('says in words whose poker cards are whose: yours face up, theirs face down', () => {
    const hand = (label: string) => {
      const group = html.match(
        new RegExp(`<div class="hand"[^>]*role="group"[^>]*>\\s*<span[^>]*>${label}</span>[\\s\\S]*?</div>`),
      );
      expect(group, label).not.toBeNull();
      return group![0];
    };
    expect(hand('Your cards')).toMatch(/aria-label="Ace of spades"[\s\S]*aria-label="King of diamonds"/);
    expect(hand('Theirs, face down').match(/aria-label="Face-down card"/g)).toHaveLength(2);
    expect(html).not.toContain('class="vs"');
  });
});

describe('a real question on the home page', () => {
  const html = dist('index.html');
  const decode = (s: string) =>
    s
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
  const figure = html.match(/<figure class="sample"[\s\S]*?<\/figure>/)?.[0] ?? '';
  const id = figure.match(/data-question="([^"]+)"/)?.[1] ?? '';
  const q = corpus.get(id) as { kind: string; prompt: string; options: string[]; answer: number; explanation: string };

  it('shows a question from the corpus as a lesson asks it: prompt, every option, the answer marked and why', () => {
    expect(q?.kind).toBe('choice');
    const text = decode(figure);
    expect(text).toContain(q.prompt);
    expect(text).toContain(q.explanation);
    const options = [...figure.matchAll(/<li( class="right")?[^>]*>([\s\S]*?)<\/li>/g)];
    expect(options.map((m) => decode(m[2]!.replace(/<svg[\s\S]*?<\/svg>|<[^>]+>/g, '')).trim())).toEqual(q.options);
    expect(options.findIndex((m) => m[1])).toBe(q.answer);
    // The answer is marked by more than colour: an icon with a name.
    expect(options[q.answer]![2]).toMatch(/<svg[^>]*role="img"[^>]*aria-label="The answer"/);
  });

  it('names its setting, links to the lesson that asks it, and runs no script', () => {
    expect(id).toMatch(/^life\//);
    expect(figure).toContain('At work');
    const lesson = readdirSync(new URL('../src/content/lessons/strategy/', import.meta.url)).find((file) =>
      (frontmatter(`lessons/strategy/${file}`) as { steps: { ask?: string }[] }).steps.some((s) => s.ask === id),
    )!;
    expect(figure).toContain(`href="/skills/${lesson.replace('.md', '')}/"`);
    expect(figure).not.toContain('<script');
  });
});

describe('the mark', () => {
  const png = (file: string) => {
    const b = readFileSync(new URL(`../dist/${file}`, import.meta.url));
    return { isPng: b.subarray(1, 4).toString() === 'PNG', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  };

  it("is the knight's L: a move that turns a corner, the same in the favicon and the header", () => {
    expect(dist('favicon.svg')).toContain('id="chaal"');
    expect(dist('index.html')).toMatch(/<a class="brand"[^>]*>\s*<svg[^>]*class="mark"/);
  });

  it('ships the PNG icons phones need, listed in the manifest', () => {
    const manifest = JSON.parse(dist('manifest.webmanifest')) as { icons: { src: string; sizes: string }[] };
    for (const size of [192, 512]) {
      const icon = manifest.icons.find((i) => i.sizes === `${size}x${size}`)!;
      expect(png(icon.src.slice(1))).toEqual({ isPng: true, width: size, height: size });
    }
    expect(png('apple-touch-icon.png')).toEqual({ isPng: true, width: 180, height: 180 });
    expect(dist('index.html')).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"');
  });
});

describe('strategy first', () => {
  const html = dist('index.html');
  const nav = (page: string) =>
    [
      ...dist(page)
        .match(/<nav aria-label="Main"[\s\S]*?<\/nav>/)![0]
        .matchAll(/>([a-z]+)<\/a>/g),
    ].map((m) => m[1]);

  it('leads every page with strategy, then the three places to practise: chess, poker and the labs', () => {
    for (const page of ['index.html', 'chess/index.html', 'reference/index.html'])
      expect(nav(page)).toEqual(['strategy', 'chess', 'poker', 'labs', 'daily', 'review', 'progress']);
  });

  it('starts a newcomer on a strategy lesson, not a chess one', () => {
    const primary = html.match(/<a class="button primary" href="([^"]+)"/)![1];
    expect(primary).toMatch(/^\/skills\/[a-z-]+\/$/);
  });

  it('shows one idea in three settings on the first screen: chess, poker and work, with who it is for', () => {
    const hero = html.match(/<section class="hero[\s\S]*?<\/section>/)![0];
    expect(hero).toContain('<figure class="idea-board');
    for (const setting of ['In chess', 'In poker', 'At work']) expect(hero).toContain(setting);
    expect(hero).toMatch(/run teams/);
    expect(hero).toMatch(/students/);
  });

  it('says in the heading all three places to practise, and in the lead who it is for, without repeating the heading', () => {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)![1]!.trim();
    expect(h1).toBe('Learn strategy through chess, poker and game theory');
    const lead = html.match(/<p class="lead"[^>]*>([\s\S]*?)<\/p>/)![1];
    expect(lead).toMatch(/students/);
    expect(lead).toMatch(/run teams/);
    expect(lead).not.toMatch(/strategy|chess|poker/);
  });

  it('keeps the two buttons the only strong call: the promise and the facts behind it, then one quiet line of links', () => {
    const pitch = html.match(/<div class="pitch"[\s\S]*?<\/div>\s*<div class="one-idea/)![0];
    const after = pitch.slice(pitch.indexOf('data-testid="home-next-focus"'));
    const trust = after.match(/<p class="trust"[\s\S]*?<\/p>/)![0];
    // The trust line's links are references, counted apart: after the buttons, at most two links to go somewhere.
    const afterButtons = after.slice(after.indexOf('</div>')).replace(trust, '');
    expect(afterButtons.match(/<a /g)!.length).toBeLessThanOrEqual(2);
    expect(after.indexOf(PROMISE)).toBeLessThan(after.indexOf('href="/start/"'));
    expect(afterButtons).toContain('href="/start/"');
    expect(afterButtons).toContain('href="/daily/"');
    expect(afterButtons).not.toMatch(/class="today"/);
  });

  it('backs the promise with checkable facts near the top: the code, where the puzzles come from, the research', () => {
    const hero = html.match(/<section class="hero[\s\S]*?<\/section>/)![0];
    const trust = hero.match(/<p class="trust"[\s\S]*?<\/p>/)![0];
    expect(trust).toContain('href="https://github.com/urbanmorph/chaalwise"');
    expect(trust).toMatch(
      /href="https:\/\/github.com\/urbanmorph\/chaalwise\/blob\/main\/CREDITS.md"[^>]*>[^<]*Lichess/,
    );
    expect(trust).toContain('href="/transfer/"');
    expect(trust).not.toMatch(/<img|<svg/);
  });

  it('groups the skills by the game that trains them, each group with its game named', () => {
    const groups = [...html.matchAll(/<section class="game" data-game="([a-z]+)"/g)].map((m) => m[1]);
    expect(groups).toEqual(['chess', 'poker', 'labs']);
  });

  it('is short: the page reads in a minute, not five', () => {
    const main = html.match(/<main[\s\S]*?<\/main>/)![0];
    const words = main
      .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    expect(words.length).toBeLessThan(420);
  });

  it('has one way to start, named for the school, not a game', () => {
    const starts = [...html.matchAll(/<a class="button primary" href="([^"]+)"[^>]*>([^<]*)</g)].map((m) => [
      m[1],
      m[2]!.trim(),
    ]);
    // The same button at the top and once more at the end of the page, after how it works: one action, asked twice.
    expect(starts.map(([, text]) => text)).toEqual(['Start the first lesson', 'Start the first lesson']);
    expect(starts[1]![0]).toBe(starts[0]![0]);
    const main = html.match(/<main[\s\S]*?<\/main>/)![0];
    expect(main.lastIndexOf('class="button primary"')).toBeGreaterThan(main.indexOf('id="how-title"'));
    expect(main.match(/data-testid="home-next-focus"/g)).toHaveLength(1);
  });

  it('speaks to people who run things and to students, and keeps games off the front page', () => {
    expect(html).toMatch(/run (teams|things|organisations)/);
    expect(html).toMatch(/students/i);
    expect(html).not.toContain('Pick a game');
  });
});

describe('claims the evidence supports', () => {
  const html = dist('index.html');

  it('says carrying a skill over is more likely with practice off the board, not that naming it is enough', () => {
    expect(html).toContain('does little for general thinking');
    expect(html).toMatch(/more likely to carry over/);
    expect(html).not.toMatch(/Skills carry over when/);
  });

  it('promises new positions only for chess ideas, which are the ones made afresh', () => {
    expect(html).not.toContain('Each idea returns in new positions');
  });
});

describe('the footer', () => {
  const footer = dist('index.html').match(/<footer class="site-footer"[\s\S]*?<\/footer>/)![0];
  const REPO = 'https://github.com/urbanmorph/chaalwise/blob/main';

  it('links to the terms, which say it is a learning app and how to raise an issue', () => {
    expect(footer).toMatch(new RegExp(`href="${REPO}/TERMS.md"[^>]*>\\s*terms`));
  });

  it('links the credits to CREDITS.md in the repository, with no credits page on the site', () => {
    expect(footer).toMatch(new RegExp(`href="${REPO}/CREDITS.md"[^>]*>\\s*credits`));
    expect(existsSync(new URL('../dist/credits/index.html', import.meta.url))).toBe(false);
  });

  it('carries no PDGI link, and the repository no PDGI.md', () => {
    expect(footer).not.toMatch(/pdgi/i);
    expect(existsSync(new URL('../../../PDGI.md', import.meta.url))).toBe(false);
  });
});

describe('analytics', () => {
  // Cloudflare's auto-install injects the Web Analytics beacon into every page of chaalwise.com.
  // A second, hand-added one counted the same visits under another site, and the ops dashboard
  // read that one: 20 page views in 30 days against the auto-installed site's 140 (Nov 2026).
  it('leaves the beacon to Cloudflare: the built pages and scripts add none of their own', () => {
    const dist = new URL('../dist/', import.meta.url);
    const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(html|js)$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(readFileSync(new URL(f, dist), 'utf8'), f).not.toContain('cloudflareinsights.com');
  });
});
