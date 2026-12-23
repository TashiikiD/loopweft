// The landing page's script, which the build puts inside the page (fill.ts), with the map's data as DATA:
// the "Change one thing" map, and the looping clips.
/* global DATA */

const SVG = 'http://www.w3.org/2000/svg';
const byId = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 820px)');
const variables = new Map(DATA.v.map((v) => [v.id, v]));
const name = (id) => variables.get(id).n;

const shape = (tag, attributes = {}, ...children) => {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.append(...children);
  return element;
};
const html = (tag, properties = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

// ---- The map: the same curves and end marks as Loopweft. An arrowhead raises the next variable, a bar lowers it.

const map = byId('map');
const drawnLinks = new Map();
const drawnVariables = new Map();

/** The point `gap` short of (x, y) on the way to the curve's control point. */
const shorten = (x, y, mx, my, gap) => {
  const length = Math.hypot(mx - x, my - y) || 1;
  return [x + ((mx - x) / length) * gap, y + ((my - y) / length) * gap];
};

for (const link of DATA.l) {
  const a = variables.get(link.a);
  const b = variables.get(link.b);
  const mx = (a.x + b.x) / 2 - (b.y - a.y) * link.w;
  const my = (a.y + b.y) / 2 + (b.x - a.x) * link.w;
  const [x1, y1] = shorten(a.x, a.y, mx, my, 14);
  const [x2, y2] = shorten(b.x, b.y, mx, my, 19);
  const angle = Math.atan2(y2 - my, x2 - mx);
  const around = (r, turn) =>
    `${(x2 + Math.cos(angle + turn) * r).toFixed(1)} ${(y2 + Math.sin(angle + turn) * r).toFixed(1)}`;
  const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const path = shape('path', { d, fill: 'none', stroke: a.c, 'stroke-width': 1.3 });
  if (link.q) path.setAttribute('stroke-dasharray', '7 5');
  const end = link.p
    ? shape('path', { d: `M${around(7, 0)}L${around(9, 2.5)}L${around(9, -2.5)}Z`, fill: a.c })
    : shape('path', { d: `M${around(8, 1.571)}L${around(8, -1.571)}`, stroke: a.c, 'stroke-width': 3.5 });
  map.append(path, end);
  drawnLinks.set(link.id, { path, end, d });
}
// Wide, invisible copies above every line, so a thin link is easy to select.
for (const link of DATA.l) {
  const hit = shape('path', { d: drawnLinks.get(link.id).d, class: 'hit' });
  hit.addEventListener('click', () => showLink(link, true));
  map.append(hit);
}

const SHAPES = {
  crisis: () => shape('path', { d: 'M-4-10H4L10-4V4L4 10H-4L-10 4V-4Z' }),
  stress: () => shape('rect', { x: -8, y: -8, width: 16, height: 16, rx: 4 }),
  intervention: () => shape('circle', { r: 8 }),
};
for (const v of DATA.v) {
  const dot = SHAPES[v.r]?.() ?? shape('circle', { r: 9 });
  if (v.r === 'intervention') {
    dot.setAttribute('fill', 'none');
    dot.setAttribute('stroke', v.c);
    dot.setAttribute('stroke-width', 4);
  } else dot.setAttribute('fill', v.c);
  const halo = shape('circle', { r: 24, fill: v.c, opacity: 0 });
  const label = shape('text', { 'text-anchor': 'middle' });
  const group = shape('g', { transform: `translate(${v.x} ${v.y})` }, halo, dot, label);
  drawnVariables.set(v.id, { group, halo, dot, label });
  map.append(group);
}

// ---- The ripple

/** Each starting point: its variable, and the button's words. All start with a push upwards. */
const STARTS = [
  ['geopolitical_conflict', 'War breaks out'],
  ['energy_price_shocks', 'Energy prices jump'],
  ['extreme_weather', 'Extreme weather hits'],
  ['outbreak_risk', 'Disease risk rises'],
  ['adaptation_capacity', 'Preparedness improves'],
];

/**
 * Loopweft's own rule (packages/model/src/ripple.ts): the first push to reach a variable sets its direction;
 * opposite pushes at the same step are mixed, and stop there. Optional side-effect links are left out.
 */
function ripple(start) {
  const directions = { [start]: 1 };
  const steps = [];
  let edge = [start];
  while (edge.length > 0) {
    const pushes = new Map();
    const used = [];
    for (const link of DATA.l) {
      const from = directions[link.a];
      if (link.o || !from || !edge.includes(link.a) || link.b in directions) continue;
      const push = from * (link.p ? 1 : -1);
      pushes.set(link.b, (pushes.get(link.b) ?? new Set()).add(push));
      used.push([link, push]);
    }
    edge = [...pushes.keys()];
    for (const [id, found] of pushes) directions[id] = found.size > 1 ? 0 : [...found][0];
    if (edge.length > 0) steps.push({ used, reached: edge });
  }
  return { directions, steps };
}

let start = STARTS[0];
let spread = ripple(start[0]);
let shown = 1;
let chosen = null;
const mark = (direction) => (direction > 0 ? '\u25b2' : direction < 0 ? '\u25bc' : '\u00b1');

const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function paint() {
  const scale = (map.clientWidth || 1200) / 1800;
  const small = scale < 0.5;
  const size = Math.max(20, (small ? 12.5 : 14) / scale);
  const past = spread.steps.slice(0, shown);
  const latest = past.at(-1);
  const reached = new Set([start[0], ...past.flatMap((s) => s.reached)]);
  const fresh = new Set([start[0], ...latest.reached]);
  const followed = new Set(past.flatMap((s) => s.used.map(([l]) => l.id)));
  const now = new Set(latest.used.map(([l]) => l.id));

  for (const link of DATA.l) {
    const { path, end } = drawnLinks.get(link.id);
    const [opacity, width] = now.has(link.id) ? [1, 3.6] : followed.has(link.id) ? [0.42, 2.4] : [0.13, 1.3];
    path.setAttribute('opacity', link === chosen ? 1 : opacity);
    end.setAttribute('opacity', link === chosen ? 1 : opacity);
    path.setAttribute('stroke-width', link === chosen ? 6.5 : width);
  }
  const taken = [];
  for (const v of DATA.v) {
    const { group, halo, dot, label } = drawnVariables.get(v.id);
    const first = v.id === start[0];
    const picked = chosen?.a === v.id || chosen?.b === v.id;
    dot.setAttribute('opacity', reached.has(v.id) ? 1 : 0.32);
    halo.setAttribute('opacity', first ? 0.42 : fresh.has(v.id) ? 0.2 : 0);
    label.replaceChildren();
    // A small screen has room only for the chosen link's two names: the higher one above, the lower one below.
    if (!picked && (small || !fresh.has(v.id))) continue;
    const lines = v.m.split('\n');
    if (reached.has(v.id)) lines.push(`${lines.pop()} ${mark(spread.directions[v.id])}`);
    label.setAttribute('font-size', size);
    label.setAttribute('text-anchor', small && v.x < 420 ? 'start' : small && v.x > 1500 ? 'end' : 'middle');
    const write = (above) => {
      const first = above ? -20 - size * (lines.length - 1) * 1.04 : 16 + size * 1.04;
      label.replaceChildren(
        ...lines.map((text, i) => shape('tspan', { x: 0, y: first + size * i * 1.04 }, text)),
      );
      const { x, y, width, height } = label.getBBox();
      return { left: v.x + x, right: v.x + x + width, top: v.y + y, bottom: v.y + y + height };
    };
    const other = variables.get(chosen.a === v.id ? chosen.b : chosen.a);
    let box = write(small && (v.y < other.y || (v.y === other.y && v.x < other.x)));
    if (!small && taken.some((b) => meets(b, box))) box = write(true);
    taken.push(box);
    map.append(group);
  }
}

/** A light along each link of the latest step. */
function sendLights() {
  if (paused) return;
  for (const [link] of spread.steps[shown - 1].used) {
    const { path } = drawnLinks.get(link.id);
    const length = path.getTotalLength();
    const light = shape('circle', { r: 6, fill: '#fff' });
    map.append(light);
    const began = performance.now();
    const move = (time) => {
      const t = Math.min(1, Math.max(0, (time - began) / 1000));
      const at = path.getPointAtLength(length * t * t * (3 - 2 * t));
      light.setAttribute('cx', at.x);
      light.setAttribute('cy', at.y);
      if (t < 1) requestAnimationFrame(move);
      else light.remove();
    };
    move(began);
  }
}

function showStep() {
  const { used } = spread.steps[shown - 1];
  const total = 1 + spread.steps.slice(0, shown).reduce((sum, s) => sum + s.reached.length, 0);
  const last = shown === spread.steps.length;
  byId('stage').textContent = shown === 1 ? 'First step' : `Step ${shown}`;
  byId('said').textContent =
    `${start[1]}. ${total} of ${DATA.v.length} variables reached so far, if every dashed link’s conditions hold. ` +
    `This step follows ${used.length} ${used.length === 1 ? 'link' : 'links'}.`;
  byId('cardhome').append(byId('card'));
  byId('steps').replaceChildren(
    ...used.map(([link, push]) => {
      const button = html(
        'button',
        { type: 'button' },
        html('span', {}, `${name(link.a)} \u2192 ${name(link.b)}`),
        html('i', {}, `${mark(push)} ${push > 0 ? 'more' : 'less'}`),
      );
      button.dataset.id = link.id;
      button.addEventListener('click', () => showLink(link, false, button));
      return html('li', {}, button);
    }),
  );
  byId('steps').scrollTop = 0;
  byId('next').disabled = last;
  byId('next').textContent = last ? 'That’s as far as it goes' : 'Follow it one step further';
  showLink(used[0][0]);
  sendLights();
}

const EVIDENCE = {
  explicit: 'Described directly in the source.',
  synthesis: 'Built by combining claims from the sources.',
  illustrative: 'A candidate link, untested in these sources.',
};

/** A link's sources, each with its pages, one to a line. */
function citations(link) {
  const pages = new Map();
  for (const [source, where] of link.c) pages.set(source, [...(pages.get(source) ?? []), where]);
  return [...pages].flatMap(([id, cited], i) => {
    const source = DATA.s[id];
    const where = cited.join(', ');
    const title = source.d ? html('a', { href: `https://doi.org/${source.d}` }, source.n) : source.n;
    return [...(i > 0 ? [html('br')] : []), title, `, ${/[^\w.]/.test(where) ? 'pages' : 'page'} ${where}`];
  });
}

/** `pressed` is the row the link was chosen from, when it was the list and not the map. */
function showLink(link, fromMap = false, pressed = null) {
  chosen = link;
  const rows = [
    ['Effect', `When the first rises, the second tends to ${link.p ? 'rise' : 'fall'}.`],
    ['Certainty', `${link.q ? 'Depends on conditions. ' : ''}${EVIDENCE[link.e]}`],
    ['Source', ...citations(link)],
  ];
  byId('card').replaceChildren(
    html('h3', {}, `${name(link.a)} \u2192 ${name(link.b)}`),
    html('p', {}, link.t),
    html('dl', {}, ...rows.flatMap(([term, ...said]) => [html('dt', {}, term), html('dd', {}, ...said)])),
  );
  // On a narrow screen the card opens under the link it explains, where the link is in the list.
  let place = byId('cardhome');
  const before = pressed?.getBoundingClientRect().top;
  for (const button of byId('steps').querySelectorAll('button')) {
    const current = button.dataset.id === link.id;
    button.setAttribute('aria-current', current);
    if (current && narrow.matches) place = button.parentElement;
  }
  place.append(byId('card'));
  // Closing the card above a pressed row must not move that row away from the finger.
  if (pressed && narrow.matches) {
    scrollBy({ top: pressed.getBoundingClientRect().top - before, behavior: 'instant' });
  }
  paint();
  if (fromMap && narrow.matches) byId('card').scrollIntoView({ block: 'nearest' });
}

function begin(choice) {
  start = choice;
  spread = ripple(start[0]);
  shown = 1;
  for (const button of byId('picks').children) {
    button.setAttribute('aria-pressed', button.textContent === start[1]);
  }
  showStep();
}

byId('picks').append(
  ...STARTS.map((choice) => {
    const button = html('button', { type: 'button', className: 'pick' }, choice[1]);
    button.addEventListener('click', () => begin(choice));
    return button;
  }),
);
byId('next').addEventListener('click', () => {
  shown += 1;
  showStep();
});

// ---- The looping clips: each plays while it is on screen, unless motion is paused.

let paused = calm.matches;
const clips = [...document.querySelectorAll('.clip')];
const onScreen = new Set();

function playOrPause(clip) {
  if (!paused && onScreen.has(clip)) clip.play().catch(() => {});
  else clip.pause();
}
function setPaused(value) {
  paused = value;
  byId('still').textContent = paused ? 'Play motion' : 'Pause motion';
  for (const clip of clips) playOrPause(clip);
}
const observer = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (isIntersecting) onScreen.add(target);
      else onScreen.delete(target);
      playOrPause(target);
    }
  },
  { threshold: 0.25 },
);
for (const clip of clips) observer.observe(clip);
byId('still').addEventListener('click', () => setPaused(!paused));
calm.addEventListener('change', () => setPaused(calm.matches));
byId('watch').addEventListener('click', () => {
  byId('movie')
    .play()
    .catch(() => {});
});

setPaused(paused);
begin(start);
new ResizeObserver(paint).observe(map);
narrow.addEventListener('change', () => showLink(chosen));
