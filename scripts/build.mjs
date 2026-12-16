// Package the same files loaded by index.html into one offline HTML file.
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

export function bundle() {
  const html = read('index.html');
  const scripts = [...html.matchAll(/<script src="(src\/play\/[\w.-]+\.js)"><\/script>/g)];
  const tags = scripts.map(match => match[0]).join('\n');
  if (!scripts.length || !html.includes(tags)) {
    throw new Error('Expected consecutive game scripts in index.html');
  }

  const code = scripts.map(([, path]) => read(path)).join('\n;\n');
  const result = html
    .replace(/<link rel="stylesheet" href="(src\/play\/[\w.-]+\.css)">/g,
      (_, path) => '<style>' + read(path) + '</style>')
    .replace(/src="(src\/play\/[\w.-]+\.png)"/g, (_, path) => {
      const bytes = readFileSync(new URL(path, root));
      return 'src="data:image/png;base64,' + bytes.toString('base64') + '"';
    })
    .replace(tags, () => '<script>\n' + code + '\n</script>');
  if (/\b(?:src|href)=["'](?:src|assets)\//.test(result)) {
    throw new Error('Unpacked local reference in the generated HTML');
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = bundle();
  const dist = new URL('dist/', root);
  mkdirSync(dist, { recursive: true });
  const output = new URL('Slush-EXE.html', dist);
  const temp = new URL('.build-' + process.pid, dist);
  writeFileSync(temp, html);
  renameSync(temp, output);
  console.log('Built ' + fileURLToPath(output) + ' (' + Buffer.byteLength(html) + ' bytes)');
}
