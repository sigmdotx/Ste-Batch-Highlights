import { checkLicenses } from './check-licenses.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = async file => JSON.parse(await readFile(join(root, file), 'utf8'));
const ui = await readJson('AeroPreview/aero/package.json');
const { version } = await readJson('node_modules/electron/package.json');
const checksums = await readJson('node_modules/electron/checksums.json');
const runtime = `electron-v${version}-win32-x64.zip`;
const windows = process.platform === 'win32';
const title = 'Ste-Batch Highlights';
const exe = title + '.exe';
const release = `Ste-Batch-Highlights-${ui.version}-win-x64`;
const build = join(root, 'build');
await mkdir(build, {recursive:true});
const stage = await mkdtemp(join(build, 'portable-'));
const output = join(stage, release);
const app = join(output, 'resources', 'app');

const run = (tool, args, cwd) => execFileSync(tool, args, {cwd, stdio:'inherit'});
async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function extractRuntime() {
  const archive = process.env.ELECTRON_WINDOWS_ZIP
    ? resolve(process.env.ELECTRON_WINDOWS_ZIP) : join(stage, runtime);
  if (!process.env.ELECTRON_WINDOWS_ZIP) {
    run(windows ? 'curl.exe' : 'curl', ['--fail','--location','--retry','2','--output',archive,
      `https://github.com/electron/electron/releases/download/v${version}/${runtime}`], stage);
  }
  if (await sha256(archive) !== checksums[runtime]) throw Error('El ZIP de Electron no coincide con el SHA-256 esperado.');
  await mkdir(output);
  if (windows) run('tar.exe', ['-xf',archive], output);
  else run('unzip', ['-q',archive], output);
  await rm(join(output,'resources','default_app.asar'));
}

async function brandExecutable() {
  const original = join(output, 'electron.exe');
  const binary = NtExecutable.from(await readFile(original), {ignoreCert:true});
  const resources = NtExecutableResource.from(binary);
  const icon = Data.IconFile.from(await readFile(join(root,'AeroPreview/ui/assets/ste-batch.ico')));
  const group = resources.entries.find(e => e.type === 14);
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icon.icons.map(i=>i.data));
  const [info] = Resource.VersionInfo.fromEntries(resources.entries);
  const [major, minor, patch] = ui.version.split('-')[0].split('.').map(Number);
  info.setFileVersion(major, minor, patch, 0, 1033);
  info.setProductVersion(major, minor, patch, 0, 1033);
  info.setStringValues({lang:1033,codepage:1200}, {
    FileDescription:title, ProductName:title, ProductVersion:ui.version,
    CompanyName:'', InternalName:exe, OriginalFilename:exe
  });
  info.outputToResourceEntries(resources.entries);
  resources.outputResource(binary);
  await writeFile(join(output,exe), Buffer.from(binary.generate()));
  await rm(original);
}

async function stageApp() {
  await mkdir(app, {recursive:true});
  for (const file of ['package.json','package-lock.json']) await copyFile(join(root,file),join(app,file));
  run(process.execPath,[process.env.npm_execpath,'ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],app);
  await rm(join(app,'package-lock.json'));
  await writeFile(join(app,'package.json'), JSON.stringify({
    name:ui.name, version:ui.version, license:ui.license, private:true, type:'module', main:'AeroPreview/aero/main.cjs'
  },null,2));
  // Preserve relative imports, the batch worker and the Steam schema.
  for (const dir of ['AeroPreview/ui','src/proto']) await cp(join(root,dir),join(app,dir),{recursive:true});
  await cp(join(root,'AeroPreview/aero'),join(app,'AeroPreview/aero'),{
    recursive:true,
    filter: path => !/\.test\.|^gpu|^ComprobarSteam|\.md$/i.test(basename(path))
  });
  // Build in a fresh directory to exclude stale files from dist.
  run(process.execPath, [process.env.npm_execpath,'run','build','--','--outDir',join(app,'dist'),'--sourceMap','false'], root);
  await copyFile(join(root,'docs/windows-portable.md'),join(output,'LEEME.md'));
}

try {
  await extractRuntime();
  await brandExecutable();
  await stageApp();
  await copyFile(join(root,'LICENSE'),join(output,'LICENSE-Ste-Batch.txt'));
  await copyFile(join(root,'THIRD_PARTY_NOTICES.md'),join(output,'THIRD_PARTY_NOTICES.md'));
  await cp(join(root,'licenses'),join(output,'licenses'),{recursive:true});
  await checkLicenses(app,output);
  const zip = release + '.zip';
  if (windows) run('tar.exe',['-a','-cf',zip,release],stage);
  else run('zip',['-q','-r',zip,release],stage);
  const digest = await sha256(join(stage,zip));
  await rename(join(stage,zip),join(build,zip));
  console.log(join(build,zip),digest);
} finally {
  await rm(stage,{recursive:true,force:true,maxRetries:3});
}
