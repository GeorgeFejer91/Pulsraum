import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const entry = fileURLToPath(import.meta.resolve('@chenglou/pretext'));
const dist = path.dirname(entry);
const destination = path.resolve('assets/pretext');
await mkdir(destination, { recursive: true });
async function copyJavaScript(directory, relative = '') {
  for (const name of await readdir(directory)) {
    const source = path.join(directory, name);
    const target = path.join(relative, name);
    if ((await stat(source)).isDirectory()) await copyJavaScript(source, target);
    else if (name.endsWith('.js')) {
      await mkdir(path.dirname(path.join(destination, target)), { recursive: true });
      await cp(source, path.join(destination, target));
    }
  }
}
await copyJavaScript(dist);
await cp(path.resolve('node_modules/@chenglou/pretext/LICENSE'), path.join(destination, 'LICENSE'));
console.log(`Copied pinned Pretext browser modules from ${path.basename(entry)}.`);

// Expand shared elements into the static page so every instance also works without JS.
const html = (await readFile('index.html', 'utf8')).replaceAll('\r\n', '\n');
const shared = new Map();
for (const [, indent, name, content] of html.matchAll(/^( *)<!-- shared ([\w-]+) -->\n([\s\S]*?)^ *<!-- \/shared -->/gm)) {
  if (shared.has(name)) throw Error('Duplicate shared block: ' + name);
  shared.set(name, content.trimEnd().split('\n').map(line => line.slice(indent.length)).join('\n'));
}
const page = html.replace(/^( *)<!-- reuse ([\w-]+) ([\w-]+) -->\n[\s\S]*?^ *<!-- \/reuse -->/gm,
  (_, indent, name, scope) => {
    const source = shared.get(name);
    if (!source) throw Error('Missing shared block: ' + name);
    const ids = new Set(Array.from(source.matchAll(/\bid="([^"]+)"/g), match => match[1]));
    const localId = id => ids.has(id) ? scope + '-' + id : id;
    const instance = source
      .replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + localId(id) + '"')
      .replace(/href="#([^"]+)"/g, (_, id) => 'href="#' + localId(id) + '"')
      .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + localId(id) + ')')
      .replace(/(aria-labelledby|aria-describedby)="([^"]+)"/g,
        (_, attr, refs) => attr + '="' + refs.split(' ').map(localId).join(' ') + '"');
    return ['<!-- reuse ' + name + ' ' + scope + ' -->', ...instance.split('\n'), '<!-- /reuse -->']
      .map(line => line ? indent + line : '').join('\n');
  });
if (page !== html) await writeFile('index.html', page);
