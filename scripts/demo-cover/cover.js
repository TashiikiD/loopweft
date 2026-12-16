// Enhance just the GitHub Pages example. Keep the native player and start-page controls.
const host = document.querySelector('.lp-start');
const template = document.querySelector('#demo-cover');
if (host && template instanceof HTMLTemplateElement) {
  const audience = host.querySelector('a[href^="?view=audience"]');
  const cards = host.querySelector('.lp-start-cards');
  const status = host.querySelector('.lp-start-status');
  const keys = host.querySelector('.lp-start-keys');
  const refs = host.querySelector('.lp-start-refs');
  const steps = [...host.querySelectorAll('.lp-start-steps')].find((section) => !section.contains(keys));
  const meta = host.querySelector('.lp-start-meta');
  if (audience && cards && status && keys && refs && meta) {
    const cover = template.content.cloneNode(true);
    cover.querySelector('[data-cover-meta]').textContent = meta.textContent;
    // Start in the audience view; rehearsal and the presenter console remain in Presenter tools.
    const play = audience.cloneNode(true);
    play.setAttribute('href', '?view=audience');
    cover.querySelector('#place').replaceWith(play);
    cover.querySelector('#status').replaceWith(status);
    cover.querySelector('#keys').append(keys);
    refs.querySelector('h2')?.remove();
    cover.querySelector('#refs').append(refs);
    const present = cover.querySelector('#present');
    present.append(cards);
    if (steps) present.append(steps);

    const visual = cover.querySelector('.lw3-visual');
    const button = cover.querySelector('.lw3-button');
    const note = cover.querySelector('.lw3-note span');
    const tag = cover.querySelector('.lw3-tag');
    for (const edge of visual.querySelectorAll('[data-edge]')) edge.setAttribute('pathLength', '100');
    let phase = -1;
    const phases = [
      ['The shock', 'Food prices spike. Where might that shock spread?', 'Follow the shock →'],
      [
        'The squeeze',
        'Costlier food can strain access and livelihoods. In some settings, unrest follows.',
        'See the ripple →',
      ],
      ['The ripple', 'Food insecurity and unrest can force people to leave home.', 'Replay trace →'],
    ];
    button.addEventListener('click', () => {
      phase = (phase + 1) % phases.length;
      visual.dataset.phase = String(phase);
      const [label, description, action] = phases[phase];
      tag.textContent = `Step ${phase + 1} of ${phases.length} · ${label}`;
      note.textContent = description;
      button.textContent = action;
    });
    host.classList.add('lw2');
    host.replaceChildren(cover);
  }
}
