import { readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const sizes = {};
for (const folder of ['assets', 'renders']) {
  const files = await readdir(path.join(root, folder), { recursive: true });
  for (const file of files.sort()) {
    const name = file.split(path.sep).join('/');
    if (name.startsWith('ending-a-prototype/') || !/\.(png|jpg|svg|webp|ogg|mp4|bin)$/i.test(name)) continue;
    sizes[folder + '/' + name] = (await stat(path.join(root, folder, file))).size;
  }
}
await writeFile(path.join(root, 'asset-sizes.js'), 'window.UntorraAssetSizes = ' + JSON.stringify(sizes, null, 2) + ';\n');
