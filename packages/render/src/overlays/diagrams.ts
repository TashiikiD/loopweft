// Native card diagrams use the same stage clock for live, instant and offline renders.
import type { CardDiagram } from '@loopweft/model';
import { h, svg } from '../dom.ts';
import type { Step } from '../step.ts';
import type { CardsState } from './cards.ts';

const glow = 'var(--lw-glow)';
const text = 'var(--lw-text)';
const muted = 'var(--lw-muted)';
function drawing(width: number, height: number, name: string) {
  return svg('svg', {
    class: 'cd-drawing',
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': name,
  });
}
function label(x: number, y: number, value: string, color = muted, anchor = 'middle') {
  const t = svg('text', { x, y, fill: color, 'font-size': 24, 'text-anchor': anchor });
  t.textContent = value;
  return t;
}
function stroke(d: string, color = glow, width = 3) {
  return svg('path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' });
}

function landscape(d: Extract<CardDiagram, { kind: 'landscape' }>, step: Step) {
  const view = drawing(620, 260, `A ball in a stability landscape: ${d.phase}`);
  const recovered = d.phase === 'recovery';
  const crisis = d.phase === 'crisis';
  const y = recovered ? 218 : crisis ? 168 : 120;
  // The old basin remains as a dotted reference as stress changes its depth.
  const profile = (base: number) =>
    `M18 36 Q80 ${base} 146 ${base} C235 ${base} 258 59 309 59 C390 59 376 212 474 212 Q551 212 603 44`;
  const ref = stroke(profile(218), muted, 2);
  ref.setAttribute('stroke-dasharray', '5 9');
  const curve = stroke(profile(y), glow, 4);
  const ridge = stroke('M309 49V238', muted, 1.5);
  ridge.setAttribute('stroke-dasharray', '4 8');
  view.append(ref, ridge, curve, label(309, 31, 'Threshold'));
  const ball = svg('circle', { cx: 0, cy: 0, r: 12, fill: text, stroke: glow, 'stroke-width': 4 });
  view.append(ball);
  const dest = crisis || recovered ? 474 : d.phase === 'trigger' ? 361 : 146;
  const from = d.phase === 'trigger' ? 146 : crisis ? 361 : recovered ? 309 : 146;
  const travel = {
    set progress(t: number) {
      const x = from + (dest - from) * t;
      const old = 218 + (y - 218) * t;
      if (d.phase === 'stress') curve.setAttribute('d', profile(old));
      const height = d.phase === 'stress' ? old : curveY(x, y);
      ball.setAttribute('cx', String(x));
      ball.setAttribute('cy', String(height - 15));
    },
  };
  step.fromTo(travel, { progress: 0 }, { progress: 1 }, step.t(0.35), step.d(1.45), { ease: 'power2.inOut' });
  return view;
}
// Solve the x coordinate of the two monotone cubic segments for the moving marker.
function curveY(x: number, base: number) {
  const cubic = (a: number, b: number, c: number, d: number, t: number) =>
    a * (1 - t) ** 3 + 3 * b * (1 - t) ** 2 * t + 3 * c * (1 - t) * t * t + d * t ** 3;
  const left = x <= 309;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2;
    if ((left ? cubic(146, 235, 258, 309, t) : cubic(309, 390, 376, 474, t)) < x) lo = t;
    else hi = t;
  }
  return left ? cubic(base, base, 59, 59, lo) : cubic(59, 59, 212, 212, lo);
}

function ring(d: Extract<CardDiagram, { kind: 'radial' }>, step: Step) {
  const view = drawing(
    880,
    510,
    `Directed relationships between ${d.nodes.length} nodes. Solid links amplify, dashed links dampen.`,
  );
  const xy = (i: number, r: number) => {
    const angle = (2 * Math.PI * i) / d.nodes.length - Math.PI / 2;
    return { x: 440 + r * Math.cos(angle), y: 246 + r * Math.sin(angle) };
  };
  for (const [j, [from, to, sign]] of d.edges.entries()) {
    const a = xy(from, 186),
      b = xy(to, 186);
    const c = { x: 440 + (a.y - b.y) * 0.09, y: 246 + (b.x - a.x) * 0.09 };
    const positive = sign === '+',
      color = positive ? glow : text;
    const path = stroke(`M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`, color, positive ? 1.7 : 3.1);
    if (!positive) path.setAttribute('stroke-dasharray', '6 5');
    const group = svg('g');
    const angle = (Math.atan2(b.y - c.y, b.x - c.x) * 180) / Math.PI;
    group.append(
      path,
      svg('path', {
        d: 'M0 0L-10 -4L-10 4Z',
        fill: color,
        transform: `translate(${b.x} ${b.y}) rotate(${angle})`,
      }),
    );
    view.append(group);
    step.fromTo(
      group,
      { opacity: 0 },
      { opacity: positive ? 0.48 : 0.94 },
      step.t(0.38 + (0.95 * j) / d.edges.length),
      step.d(0.38),
    );
  }
  d.nodes.forEach((name, i) => {
    const a = xy(i, 199),
      b = xy(i, 222);
    const on = !d.highlight?.length || d.highlight.includes(i);
    const node = svg('g');
    const align = Math.abs(b.x - 440) < 1 ? 'middle' : b.x > 440 ? 'start' : 'end';
    const shift = align === 'middle' ? (b.y > 246 ? 10 : -4) : 0;
    const t = label(b.x, b.y + 8 + shift, name, on ? text : muted, align);
    const maxWidth = align === 'middle' ? 780 : Math.min(b.x, 880 - b.x) - 8;
    if (name.length * 13 > maxWidth) {
      t.setAttribute('textLength', String(maxWidth));
      t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    node.append(svg('circle', { cx: a.x, cy: a.y, r: on ? 8 : 5, fill: on ? glow : muted }), t);
    view.append(node);
    step.fromTo(node, { opacity: 0 }, { opacity: on ? 1 : 0.6 }, step.t(0.15 + i * 0.035), step.d(0.45));
  });
  return view;
}
function transmission() {
  const view = drawing(620, 190, 'Two routes from a common shock. One weakens and one grows.');
  view.append(label(65, 102, 'Shock', text));
  for (const row of [0, 1]) {
    const y = row ? 148 : 48;
    view.append(stroke(`M113 95 C161 95 149 ${y} 196 ${y} H437`, muted, 2));
    for (const i of [0, 1, 2]) {
      view.append(
        svg('circle', { cx: 207 + i * 97, cy: y, r: row ? 6 + i * 8 : 22 - i * 8, fill: row ? glow : text }),
      );
    }
    view.append(
      stroke(`M428 ${y - 7}l10 7-10 7`, text),
      label(455, y + 8, row ? 'Escalates' : 'Dampens', row ? glow : text, 'start'),
    );
  }
  return view;
}
export function addDiagram(el: HTMLElement, state: CardsState, step: Step) {
  const d = state.diagram;
  if (!d) return;
  el.classList.add('diagram', `diagram-${d.kind}`);
  const cards = Array.from(el.querySelectorAll<HTMLElement>('.cd-card'));
  if (d.kind === 'counter') {
    for (const card of cards) {
      const number = card.querySelector<HTMLElement>('.cd-title');
      const raw = number?.textContent ?? '';
      if (!number || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) continue;
      const count = {
        set value(n: number) {
          number.textContent = n === Number(raw) ? raw : String(Math.round(n));
        },
      };
      step.fromTo(count, { value: 0 }, { value: Number(raw) }, step.t(0.5), step.d(1.55), {
        ease: 'power2.out',
      });
    }
  }
  const visual =
    d.kind === 'landscape'
      ? landscape(d, step)
      : d.kind === 'radial'
        ? ring(d, step)
        : d.kind === 'transmission'
          ? transmission()
          : null;
  if (visual) {
    const section = h('div', { class: 'cd-visual' }, visual);
    cards[0]?.before(section);
    step.fromTo(section, { opacity: 0 }, { opacity: 1 }, step.t(0.18), step.d(0.45));
  }
}
