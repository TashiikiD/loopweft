// Wrap only the public example. Studio and CLI exports still use the native start page.
import { readFileSync } from 'node:fs';

function coverFile(name, encoding) {
  return readFileSync(new URL(`./demo-cover/${name}`, import.meta.url), encoding);
}

export function withDemoCover(html) {
  if (!html.endsWith('</html>\n') || !html.includes('</body>')) {
    throw new Error('Expected the complete Loopweft player document.');
  }
  const markup = coverFile('cover.html', 'utf8').replace(
    /\{\{([a-z-]+)\}\}/g,
    (_slot, name) => `data:image/webp;base64,${coverFile(`${name}.webp`).toString('base64')}`,
  );
  const enhancement = [
    '<template id="demo-cover">',
    markup,
    '</template>',
    '<style>',
    coverFile('cover.css', 'utf8'),
    '</style>',
    '<script type="module">',
    coverFile('cover.js', 'utf8'),
    '</script>',
  ].join('\n');
  return html.replace('</body>', () => `${enhancement}\n</body>`);
}
