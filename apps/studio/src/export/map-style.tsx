// Flat or in 3D, for one export: it starts as the map's Look has it (Map workspace, Look), and choosing here
// changes only the file being made. Shown where the choice exists: not for a stage without a 3D map.
import { canBe3d, type MapStyle, mapStyleOf, type Project } from '@loopweft/model';
import { Group, Radio } from '@mantine/core';
import { useState } from 'react';

export function useMapStyle(project: Project) {
  const [chosen, setChosen] = useState<MapStyle | null>(null);
  const own = mapStyleOf(project);
  return { style: canBe3d(project) ? (chosen ?? own) : 'flat', choose: setChosen, own } as const;
}

export function MapStyleChoice({
  project,
  name,
  value,
  onChange,
  description,
  disabled = false,
}: {
  project: Project;
  /** The radio buttons' own name (each card has its own). */
  name: string;
  value: MapStyle;
  onChange(style: MapStyle): void;
  /** What choosing 3D means for this file. */
  description: string;
  disabled?: boolean;
}) {
  if (!canBe3d(project)) return null;
  const own = mapStyleOf(project);
  const mark = (style: MapStyle) => (style === own ? ' (the map’s own look)' : '');
  return (
    <Radio.Group
      label="Map"
      description={value === '3d' ? description : undefined}
      value={value}
      onChange={(v) => onChange(v as MapStyle)}
      name={name}
    >
      <Group gap="lg" mt={4}>
        <Radio value="flat" label={`Flat${mark('flat')}`} disabled={disabled} />
        <Radio value="3d" label={`3D${mark('3d')}`} disabled={disabled} />
      </Group>
    </Radio.Group>
  );
}
