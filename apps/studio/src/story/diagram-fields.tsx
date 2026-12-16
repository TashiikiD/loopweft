import { type CardDiagram, CardDiagramSchema } from '@loopweft/model';
import { Button, Select, Stack, Text, Textarea } from '@mantine/core';
import { useState } from 'react';

const choices = [
  { value: '', label: 'Standard cards' },
  { value: 'sidebar', label: 'Sidebar' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'landscape', label: 'Stability landscape' },
  { value: 'transmission', label: 'Transmission paths' },
  { value: 'counter', label: 'Animated counter' },
  { value: 'radial', label: 'Radial relationships' },
];

type Ring = Extract<CardDiagram, { kind: 'radial' }>;

function RingInputs({ diagram, save }: { diagram?: Ring; save: (d: Ring) => void }) {
  const [names, setNames] = useState(diagram?.nodes.join('\n') ?? '');
  const [links, setLinks] = useState(
    diagram?.edges.map(([x, y, s]) => `${x + 1} ${y + 1} ${s}`).join('\n') ?? '',
  );
  const [focus, setFocus] = useState(diagram?.highlight?.map((i) => i + 1).join(' ') ?? '');
  const rows = (s: string) =>
    s.trim()
      ? s
          .trim()
          .split(/\r?\n/)
          .map((t) => t.trim())
      : [];
  const nodes = rows(names);
  const edges = rows(links).map((line) => {
    const [x, y, sign, ...extra] = line.split(/\s+/);
    return [Number(x) - 1, Number(y) - 1, extra.length ? null : sign];
  });
  const highlight = focus
    .trim()
    .split(/\s+/)
    .map((v) => Number(v) - 1);
  const parsed = CardDiagramSchema.safeParse({
    kind: 'radial',
    nodes,
    edges,
    ...(focus.trim() ? { highlight } : {}),
  });
  return (
    <Stack gap="xs">
      <Textarea
        label="Nodes"
        description="One per line, 2 to 24. The first is node 1."
        value={names}
        onChange={(e) => setNames(e.currentTarget.value)}
        rows={4}
      />
      <Textarea
        label="Directed links"
        description="One per line. For example, 1 2 + means 1 amplifies 2. Use - to dampen."
        value={links}
        onChange={(e) => setLinks(e.currentTarget.value)}
        rows={3}
      />
      <Textarea
        label="Highlight nodes"
        description="Optional node numbers separated by spaces."
        value={focus}
        onChange={(e) => setFocus(e.currentTarget.value)}
        rows={1}
      />
      {!parsed.success && (
        <Text size="xs" role="status">
          Check the node list, link signs and node numbers. Each link must connect two different nodes.
        </Text>
      )}
      <Button
        size="xs"
        disabled={!parsed.success}
        onClick={() => {
          if (parsed.success && parsed.data.kind === 'radial') save(parsed.data);
        }}
      >
        Apply ring
      </Button>
    </Stack>
  );
}

export function DiagramFields({
  diagram,
  set,
}: {
  diagram?: CardDiagram;
  set: (diagram: CardDiagram | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const ring = diagram?.kind === 'radial' ? diagram : undefined;
  return (
    <Stack gap="xs">
      <Select
        size="xs"
        label="Card layout"
        data={choices}
        allowDeselect={false}
        value={adding ? 'radial' : (diagram?.kind ?? '')}
        onChange={(kind) => {
          setAdding(kind === 'radial' && !ring);
          if (kind === 'radial') return;
          if (!kind) {
            set(null);
            return;
          }
          set(CardDiagramSchema.parse({ kind, ...(kind === 'landscape' ? { phase: 'stress' } : {}) }));
        }}
      />
      {!adding && diagram?.kind === 'landscape' && (
        <Select
          label="Landscape phase"
          size="xs"
          data={['stress', 'trigger', 'crisis', 'recovery']}
          value={diagram.phase}
          allowDeselect={false}
          onChange={(phase) => set(CardDiagramSchema.parse({ kind: 'landscape', phase }))}
        />
      )}
      {!adding && diagram?.kind === 'counter' && (
        <Text size="xs">Put a whole number in each card title and its meaning on the line below.</Text>
      )}
      {!adding && diagram?.kind === 'timeline' && (
        <Text size="xs">Use each title for a date and the line below for the event.</Text>
      )}
      {(adding || ring) && (
        <RingInputs
          key={JSON.stringify(ring)}
          diagram={ring}
          save={(value) => {
            setAdding(false);
            set(value);
          }}
        />
      )}
    </Stack>
  );
}
