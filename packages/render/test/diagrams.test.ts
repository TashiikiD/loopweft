// @vitest-environment jsdom
import { ManualClock, Motion } from '@loopweft/motion';
import { expect, it } from 'vitest';
import { CardsView } from '../src/overlays/cards.ts';
import { example, stepAt } from './helpers.ts';

it('plays, pauses and lands the public diagrams without leaving stale panels', () => {
  const project = example();
  const host = document.createElement('div');
  const clock = new ManualClock();
  const motion = new Motion(clock);
  const cards = new CardsView(host, motion, project);
  const show = (key: string) =>
    cards.apply(
      stepAt(project, key).overlays.find((o) => o.type === 'cards'),
      'smooth',
    );
  show('S02.1');
  motion.landAll();
  expect(host.querySelectorAll('.cd-card')).toHaveLength(2);
  show('S02.2');
  motion.landAll();
  expect(host.querySelectorAll('.cd-card')).toHaveLength(6);
  show('S03.4');
  clock.advance(0.65);
  const x = () => Number(host.querySelector('.cd-drawing circle')?.getAttribute('cx'));
  const start = x();
  expect(start).toBeGreaterThan(146);
  expect(start).toBeLessThan(361);
  motion.setPaused(true);
  clock.advance(2);
  expect(x()).toBe(start);
  motion.setPaused(false);
  motion.landAll();
  expect(x()).toBe(361);
  show('S05.6');
  clock.advance(0.75);
  const count = () => Number(host.querySelector('.cd-title')?.textContent);
  expect(count()).toBeGreaterThan(0);
  expect(count()).toBeLessThan(342);
  motion.landAll();
  expect(count()).toBe(342);
  show('S06.2');
  motion.landAll();
  expect(host.querySelectorAll('.cd-drawing circle')).toHaveLength(14);
  expect(host.querySelectorAll('path[stroke-dasharray]')).toHaveLength(6);
  show('S07.6');
  motion.landAll();
  expect(host.querySelector('.diagram')).toBeNull();
});
