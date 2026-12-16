// Audience-facing adaptations of the public example's cues, notes and cited tables.
// No presenter-only text or graphics are imported from the original talk.
import { loopStats } from '../loops.ts';
import type { CardDiagram, Overlay, Project, Step } from '../schema.ts';
import { resolveLevels } from '../story.ts';
import { interactions, traps } from './trap-network.ts';

type Cards = Extract<Overlay, { type: 'cards' }>;
type Lines = [string, string?][];
function panel(
  diagram: CardDiagram,
  title: string,
  lines: Lines,
  citations: Cards['citations'],
  place: Cards['place'] = 'left',
): Cards {
  return {
    type: 'cards',
    title,
    diagram,
    place,
    items: lines.map(([title, sub]) => ({ title, ...(sub ? { sub } : {}) })),
    ...(citations?.length ? { citations } : {}),
  };
}
function timeline(id: string): Cards | undefined {
  const dates: Lines = [
    ['1972', 'The Limits to Growth explores pressures on a finite planet.'],
    ['1993', 'Edgar Morin and Anne Brigitte Kern introduce “polycrise”.'],
    ['2013', 'Mark Swilling revives the term after the financial crisis.'],
    ['2016', 'Jean-Claude Juncker describes Europe’s overlapping crises.'],
    ['2021–22', 'Adam Tooze popularizes the term. The Cascade Institute defines a global polycrisis.'],
    ['2023', 'The World Economic Forum brings the debate to Davos.'],
  ];
  const history = [
    { source: 'D', pages: '2' },
    { source: 'L', pages: '2' },
  ];
  switch (id) {
    case '1':
      return panel({ kind: 'timeline' }, 'Before the name', dates.slice(0, 2), history, 'center');
    case '2':
      return panel(
        { kind: 'timeline' },
        'How the term spread',
        dates,
        [...history, { source: 'WEB_WEF' }],
        'center',
      );
    case '3':
      return panel(
        { kind: 'timeline' },
        'Interlocking shocks predate the term',
        [
          ['1970s', 'Oil shocks spread through energy markets and national economies.'],
          ['2008–09', 'Food, fuel and financial crises converge.'],
        ],
        [{ source: 'L', pages: '5' }],
        'center',
      );
    case '4':
      return panel(
        { kind: 'sidebar' },
        'How institutions use the idea',
        [
          ['Toolkit', 'The EU Joint Research Centre maps cascades and looks for interventions.'],
          ['Policy', 'Global Affairs Canada uses the term in its crisis response plan.'],
          ['Risk assessment', 'The World Economic Forum examines overlapping risks.'],
          ['Research', 'The Cascade Institute studies causal mechanisms.'],
        ],
        ['WEB_EU_JRC', 'WEB_GAC', 'WEB_WEF', 'L'].map((source) => ({ source })),
        'center',
      );
    case '5':
      return panel(
        { kind: 'sidebar' },
        'Four framings from 50 experts',
        [
          ['Structural roots', 'Capitalism and colonialism shape exposure to harm.'],
          ['Networked shocks', 'Tightly coupled systems transmit disruption.'],
          ['Governance', 'Global institutions struggle to coordinate a response.'],
          ['Conceptual rigour', 'What makes a set of crises a polycrisis?'],
        ],
        [{ source: 'D', pages: '1, 5' }],
        'center',
      );
  }
}

function ring(id: string): Cards | undefined {
  const rows: Record<string, [string, string, number[]?]> = {
    '1': [
      '14 Anthropocene traps',
      'Practices that once helped societies adapt can become difficult to escape.',
    ],
    '2': ['87 assessed interactions', '81 amplify (+) and 6 dampen (−). These are expert judgements.'],
    '3': ['Influence and exposure', 'Short-termism amplifies 12 traps. Eleven amplify overshoot.', [10, 2]],
    '4a': [
      'Initiation → scaling → masking → trapping',
      '12 of 14 traps may already be in an advanced phase.',
    ],
    '4b': [
      'Mapping the traps',
      'Our interpretation finds counterparts for 12 traps. The highlighted two have no match.',
      [7, 12],
    ],
    '4c': [
      'Four root traps',
      'Division, short-termism, overconsumption and technological autonomy.',
      [3, 10, 11, 8],
    ],
  };
  const row = rows[id];
  if (!row) return;
  const [title, sub, highlight] = row;
  const edges =
    id === '2' ? interactions : id === '3' ? interactions.filter(([a, b]) => a === 10 || b === 2) : [];
  return panel(
    { kind: 'radial', nodes: traps, edges, ...(highlight ? { highlight } : {}) },
    'Anthropocene traps',
    [[title, sub]],
    edges.length ? [{ source: 'JS', pages: '23–29' }] : [{ source: 'J', pages: id === '4c' ? '8' : '1, 4' }],
  );
}

function visual(p: Project, scene: string, step: Step): Cards | undefined {
  const id = step.id;
  if (scene === 'S02') return timeline(id);
  if (scene === 'S06') return ring(id);
  if (scene === 'S03' && id === '2')
    return panel(
      { kind: 'sidebar' },
      'Why now?',
      [
        [
          'More connected',
          'Between 1980 and 2022, merchandise trade rose twelvefold in current prices. Air freight grew sixfold.',
        ],
        ['Less stable', 'Growing pressure on Earth systems leaves less room to absorb a shock.'],
      ],
      [{ source: 'L', pages: '5–6' }],
    );
  if (scene === 'S03' && ['3a', '3b', '3c'].includes(id)) {
    const [phase, title, sub] = (
      {
        '3a': [
          'stress',
          'Slow stress',
          'The basin becomes shallower. Smaller disturbances can push the system out.',
        ],
        '3b': ['trigger', 'Fast trigger', 'A shock carries the system over the threshold.'],
        '3c': [
          'crisis',
          'Crisis',
          'The system leaves its previous equilibrium. The change is sudden and harmful.',
        ],
      } as const
    )[id as '3a' | '3b' | '3c'];
    return panel(
      { kind: 'landscape', phase },
      'Stability landscape',
      [[title, sub]],
      [{ source: 'L', pages: '7' }],
    );
  }
  if (scene === 'S10' && id === '2')
    return panel(
      { kind: 'landscape', phase: 'recovery' },
      'Stability landscape',
      [['A new basin', 'A crisis can also open a path to a more resilient state.']],
      [{ source: 'D' }, { source: 'B' }],
    );
  if (scene === 'S04' && id === '5')
    return panel(
      { kind: 'transmission' },
      'Transmission depends on conditions',
      [
        ['Buffered', 'Reserves and social protection can absorb a price shock.'],
        ['Escalating', 'Tight coupling and high exposure let a shock spread.'],
      ],
      [
        { source: 'B', pages: '2–5' },
        { source: 'S', pages: '7' },
      ],
    );
  if (scene === 'S05' && ['1', '2', '3', '4', '5', '6a'].includes(id)) {
    const all = id === '6a';
    const lit = new Set(resolveLevels(p, step.map).litLinks);
    const stats = loopStats(p, all ? { maxLength: 6 } : { filter: (l) => lit.has(l.id) });
    if (stats.capped) throw new Error('Cannot show a partial count of feedback loops.');
    return panel(
      { kind: 'counter' },
      'Feedback loops',
      [
        [
          String(stats.count),
          all ? 'Whole map · up to six links per loop' : 'Closed paths through the highlighted links',
        ],
      ],
      undefined,
      'bottom-left',
    );
  }
}

/** Use the same adapter for a fresh deck conversion and for the public export. */
export function restoreStoryVisuals(p: Project): Project {
  const labels: Record<string, string> = {
    WEB_EU_JRC: 'EU Joint Research Centre',
    WEB_GAC: 'Global Affairs Canada',
    WEB_WEF: 'World Economic Forum',
  };
  for (const source of p.sources) if (!source.label && labels[source.id]) source.label = labels[source.id];
  for (const scene of p.story.scenes) {
    for (const step of scene.steps) {
      const overlay = visual(p, scene.id, step);
      if (!overlay) continue;
      if (overlay.diagram?.kind === 'radial' || (scene.id === 'S03' && step.id === '2')) {
        step.map.camera = { ...step.map.camera, frame: 'right' };
      }
      step.overlays = [overlay, ...step.overlays.filter((o) => o.type !== 'cards' || !o.diagram)];
    }
  }
  return p;
}
