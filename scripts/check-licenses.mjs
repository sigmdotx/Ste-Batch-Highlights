import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFile(file, 'utf8');
const json = async file => JSON.parse(await read(file));
const approved = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-3-Clause', 'BlueOak-1.0.0']);
const supplements = new Map([
  ['@nodable/base-output-builder@2.0.1', 'nodable.txt'],
  ['@nodable/compact-builder@2.0.1', 'nodable.txt'],
  ['@nodable/entities@3.1.0', 'nodable.txt'],
  ['qrcode-generator@2.0.4', 'qrcode-generator.txt']
]);

function verifyText(text, license, name) {
  const expected = {
    'MIT': /permission is hereby granted/i,
    'Apache-2.0': /Apache License\s+Version 2\.0/i,
    'BSD-3-Clause': /Redistribution and use in source and binary forms/i
  }[license];
  if (!expected?.test(text) || !/copyright/i.test(text)) {
    throw Error('Review license text for ' + name);
  }
}

export async function checkLicenses(app = root, output = join(root,'build')) {
  const {packages} = await json(join(root,'package-lock.json'));
  const production = new Set();
  let development = 0;
  const notices = ['Ste-Batch Highlights — third-party npm licenses'];
  for (const [dir, entry] of Object.entries(packages)) {
    if (!dir) continue;
    if (!approved.has(entry.license)) throw Error('Review license declaration for ' + dir);
    if (entry.dev) { development++; continue; }
    production.add(dir);
    const folder = join(app,dir);
    const pkg = await json(join(folder,'package.json'));
    const id = pkg.name + '@' + pkg.version;
    if (!dir.endsWith('node_modules/' + pkg.name) || pkg.version !== entry.version || pkg.license !== entry.license) {
      throw Error('Package metadata differs from lockfile for ' + dir);
    }
    const supplemental = supplements.get(id);
    const text = await read(supplemental ? join(root,'licenses',supplemental) : join(folder,'LICENSE'));
    verifyText(text,pkg.license,id);
    notices.push(id + ' (' + pkg.license + ')\n\n' + text.trim());
    if (pkg.name === 'protobufjs') {
      const google = await read(join(folder,'google','LICENSE'));
      verifyText(google,'BSD-3-Clause','protobufjs/google');
      notices.push('protobufjs/google\n\n' + google.trim());
    }
  }
  if (app !== root) {
    const installed = await json(join(app,'node_modules','.package-lock.json'));
    const actual = Object.keys(installed.packages).filter(Boolean);
    if (actual.length !== production.size || actual.some(dir => !production.has(dir))) {
      throw Error('Review unexpected packages in the Windows installation');
    }
    verifyText(await read(join(output,'LICENSE')),'MIT','Electron');
    const chromium = await read(join(output,'LICENSES.chromium.html'));
    if (!/ffmpeg/i.test(chromium) || !/copyright/i.test(chromium)) throw Error('Missing Chromium notices');
  }
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'THIRD_PARTY_LICENSES.txt'), notices.join('\n\n' + '-'.repeat(64) + '\n\n') + '\n');
  console.log('License check passed for %d runtime packages and %d development declarations.',production.size,development);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await checkLicenses();
