import { report } from "../../dist/services/RuntimeLog.js";
// Connect the UI to the compiled SteamHighlightExtractor backend.
import { readFile, readdir, mkdir, lstat, realpath, stat } from 'node:fs/promises';
import { join, basename, dirname } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { detectSteamInstallPath, discoverRecordingPaths } from '../../dist/services/SteamPathResolver.js';
import { discoverGameTimelines } from '../../dist/services/GameRecordingDiscovery.js';
import { readTimeline, resolveTime, issue } from './timelines.mjs';
import { readRecordingIndex } from '../../dist/services/RecordingIndexService.js';
import { discoverRecordingMediaSources } from '../../dist/services/RecordingCatalogService.js';
import { findMatchingMediaSources } from '../../dist/services/RecordingSessionService.js';
import { buildSegmentRanges, buildMediaRanges } from '../../dist/services/RecordingAvailabilityService.js';
import { classifyTimeline } from '../../dist/services/TimelineEventService.js';
import { buildKillSequences } from '../../dist/services/KillSequenceService.js';
import { createEventSynchronizer } from '../../dist/services/EventSynchronizationService.js';
import { buildClipWindow } from '../../dist/services/ClipWindowService.js';
import { exportHighlight } from '../../dist/services/RecordingExportService.js';
import { readGameCache } from '../../dist/services/CacheManager.js';
import { CACHE_DIR } from '../../dist/config/CachePaths.js';

import { createDashReader } from './dash.mjs';
const debug = process.env.STEAM_HIGHLIGHTS_DEBUG === '1';
const batchURL = new URL('../../dist/services/BatchExportService.js', import.meta.url);

// The catalog, DASH player and single exports can run without batch support.
async function loadBatch() {
  try {
    const service = await import(batchURL.href);
    if (typeof service.exportBatch !== 'function')
      throw Error('BatchExportService no expone exportBatch. Revisa la versión de develop.');
    if (debug) console.info('[Exportación] BatchExportService.exportBatch');
    return service.exportBatch;
  } catch (error) {
    // Propagate syntax errors and missing dependencies inside the batch module.
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || error.url !== batchURL.href) throw error;
    console.warn('[Exportación] Falta BatchExportService.js. Usando exportHighlight en serie. ' +
      'Comprueba src/services/BatchExportService.ts en la rama actual y vuelve a compilar.');
    return null;
  }
}
const numeric = id => /^[1-9]\d{0,19}$/.test(id);
const fingerprint = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const byRecent = (a, b) => b.stamp.localeCompare(a.stamp);
const known = { '1422450': 'Deadlock', '730': 'Counter-Strike 2', '518790': 'theHunter: Call of the Wild', '1551360': 'Forza Horizon 5', '2161700': 'Persona 3 Reload' };

async function folders(path) {
  try { return await readdir(path, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

import { readProfiles } from './profiles.mjs';

async function firstArtwork(paths, found) {
  for (const path of paths) {
    const info = await lstat(path).catch(() => null);
    if (!info?.isFile() || info.size > 5 * 1024 * 1024) continue;
    const bytes = await readFile(path).catch(() => null);
    if (!bytes) continue;
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    if (jpeg || png) {
      found?.(path);
      return { type: jpeg ? 'image/jpeg' : 'image/png', bytes };
    }
  }
  return null;
}

async function gameInfo(id, steam, covers) {
  const cached = await readGameCache(id).catch(() => null);
  const dir = steam && numeric(id) ? join(steam, 'appcache', 'librarycache') : null;
  const paths = names => names.flatMap(name => [
    join(CACHE_DIR, 'images', 'games', id, name),
    ...(dir ? [join(dir, id, name), join(dir, id + '_' + name)] : [])
  ]);
  const image = await firstArtwork(paths([
    'library_600x900.jpg', 'library_600x900_2x.jpg', 'capsuleV5.jpg', 'capsule.jpg',
    'library_hero.jpg', 'header.jpg'
  ]), path => covers.set(id, path));
  // Keep the sidebar icon independent of the cover and banner.
  const iconPaths = paths(['icon.jpg', 'icon.png']);
  if (dir) {
    const folder = join(dir, id);
    const entries = await folders(folder).catch(() => []);
    for (const entry of entries) {
      if (entry.isFile() && /^[a-f0-9]{40}\.(?:jpe?g|png)$/i.test(entry.name))
        iconPaths.unshift(join(folder, entry.name));
    }
  }
  const steamIcon = await firstArtwork(iconPaths);
  return { id, name: cached?.game.name || known[id] || 'App ' + id, image, steamIcon };
}

async function scanMedia(root) {
  let index;
  try { index = await readRecordingIndex(root); }
  catch { index = 'unreadable_index'; }
  const sources = index && typeof index === 'object' ? await discoverRecordingMediaSources([root]) : [];
  return { index, sources, indexes: new Map(index ? [[root, index]] : []) };
}

// Inspect extra files only if the reader found no source.
async function explainFolder(root, name, media) {
  const source = media.sources.find(s => s.id === name);
  if (source) return 'Segmentos de video ' + (source.video?.segmentCount ?? 0) + ' · audio ' + (source.audio?.segmentCount ?? 0);
  if (!/^bg_\d+_\d{8}_\d{6}$/.test(name)) return 'Nombre de carpeta no reconocido';
  const dir = join(root, 'video', name);
  try {
    const manifest = await stat(join(dir, 'session.mpd')).catch(e => { if (e.code !== 'ENOENT') throw e; });
    const count = (await folders(dir)).filter(f => f.isFile() && f.name.endsWith('.m4s')).length;
    const label = !manifest?.isFile() ? 'Sin session.mpd' : !manifest.size ? 'session.mpd vacío' :
      !media.index || media.index === 'unreadable_index' ? 'Sin índice legible' : 'MPD no interpretado por el lector';
    return label + ' · ' + count + ' fragmentos';
  } catch { return 'No se pudo inspeccionar la carpeta de video'; }
}

function trackRanges(track, source) {
  if (!track || !track.segmentDurationMs) return [];
  return buildMediaRanges(buildSegmentRanges(track.segmentNumbers.filter(n => n >= track.startNumber)),
    track.startNumber, track.segmentDurationMs, source.periodStartMs, source.videoDirectory);
}

// Measure session coverage independently of the event count.
function coverage(timeline, media, duration, ranges = []) {
  if (!media.index) return 'missing';
  if (media.index === 'unreadable_index') return 'damaged';
  let mismatch = false;
  for (const { indexedRecording: r, mediaSource: s } of findMatchingMediaSources(timeline, media.index, media.sources)) {
    const zero = r.recordingZeroTimelineOffsetMs;
    if (s.appId !== timeline.appId || Math.abs(r.startOffsetMs - zero - s.periodStartMs) > 1) {
      mismatch = true;
      continue;
    }
    const video = trackRanges(s.video, s), audio = trackRanges(s.audio, s);
    let v = 0, a = 0;
    while (video[v] && audio[a]) {
      const start = Math.max(r.startOffsetMs, zero + video[v].startMs, zero + audio[a].startMs);
      const end = Math.min(r.startOffsetMs + r.durationMs, zero + video[v].endMs, zero + audio[a].endMs,
        zero + s.periodStartMs + (s.declaredDurationMs ?? Infinity), duration ?? Infinity);
      // Use session milliseconds, preserve gaps and exclude the end point.
      if (Math.floor(end) > Math.ceil(start)) ranges.push([Math.ceil(start), Math.floor(end)]);
      if (video[v].endMs < audio[a].endMs) v++; else a++;
    }
  }
  if (!ranges.length) return mismatch ? 'mismatch' : 'none';
  let through = 0;
  for (const [start, end] of ranges.sort((x, y) => x[0] - y[0])) {
    if (start > through) break;
    through = Math.max(through, end);
  }
  return duration && through >= duration ? 'full' : 'partial';
}

export function createLibrary(output, steamOverride = null, thumbnails = null) {
  let sessions = new Map(), clips = new Map(), active = null;
  let scans = 0, coverState = null, lastRoot, accountIds = [];
  let covers = new Map();
  async function card(id) {
    const path = covers.get(id);
    if (!path) return null;
    const small = await smallImage('card', id, await firstArtwork([path]));
    return small?.bytes ?? null;
  }
  async function smallImage(kind, id, source) {
    if (!source || !thumbnails) return null;
    const bytes = await thumbnails.image(kind, id, source.bytes).catch(() => null);
    return bytes ? { type: 'image/png', bytes } : null;
  }
  async function profiles() {
    const rows = await readProfiles(lastRoot, accountIds);
    for (const row of rows) row.photo = await smallImage('avatar', row.id, row.photo) ?? row.photo;
    return rows;
  }
  const dash = createDashReader();
  async function readClips(accountId, appId, index) {
    const rows = [];
    const dir = join(output, accountId, appId);
    for (const file of await folders(dir)) {
      if (!file.isFile() || !/\.mp4$/i.test(file.name)) continue;
      const path = join(dir, file.name);
      const stat = await lstat(path).catch(() => null);
      if (!stat?.isFile()) continue;
      const id = fingerprint([accountId, appId, file.name]);
      const match = /^SH_(\d{14})_([a-z_]+)_(\d+)ms_[\da-f-]+\.mp4$/i.exec(file.name);
      rows.push({
        id, name: file.name.slice(0, -4),
        kind: match?.[2] || (/^\d+_timeline_\d+_\d+_event_\d+\.mp4$/i.test(file.name) ? 'unknown' : null), durationMs: match ? Number(match[3]) : null, modified: stat.mtimeMs
      });
      index.set(id, path);
    }
    return rows.sort((a, b) => b.modified - a.modified);
  }

  // Refresh only the output folder so the current DASH session stays valid.
  async function exportedClips(sessionId) {
    const { t } = sessions.get(sessionId);
    return readClips(t.accountId, t.appId, clips);
  }

  async function catalog() {
    if (debug) console.log('[Catálogo] lectura', ++scans);
    const detected = process.platform === 'win32' ? await detectSteamInstallPath() : null;
    const steam = steamOverride || detected;
    const accounts = new Map(), games = new Set(), nextSessions = new Map(), nextClips = new Map();
    const warnings = [];
    function group(accountId, appId) {
      if (!accounts.has(accountId)) accounts.set(accountId, {
        id: accountId, library: []
      });
      const account = accounts.get(accountId);
      let item = account.library.find(x => x.id === appId);
      if (!item) {
        item = { id: appId, history: [], clips: [] };
        account.library.push(item);
        games.add(appId);
      }
      return item;
    }
    let roots = [];
    if (!steam) warnings.push('No se detectó Steam. Comprueba la instalación desde Configuración → Diagnóstico de lectura.');
    else {
      try { roots = await discoverRecordingPaths(steam); }
      catch { warnings.push('No se pudo leer la carpeta userdata de Steam.'); }
    }
    const userdata = steam ? join(steam, 'userdata') : '';
    const diagnosis = {
      steam: steam ?? '', detected: detected ?? '', manual: Boolean(steamOverride), roots: [],
      effective: userdata ? await realpath(userdata).catch(() => '') : ''
    };
    let skipped = 0;
    for (const root of roots) {
      const accountId = basename(dirname(root));
      if (!numeric(accountId)) continue;
      const audit = { accountId, root, index: 'Sin consultar', rows: [], other: [], sources: [], folders: [], issues: [] };
      diagnosis.roots.push(audit);
      try {
        const timelines = await discoverGameTimelines([root]);
        const names = new Set(timelines.map(t => t.fileName));
        const files = await folders(join(root, 'timelines'));
        audit.other = files.filter(f => f.isFile() && /\.json$/i.test(f.name) && !names.has(f.name)).map(f => f.name);
        const dirs = await folders(join(root, 'video')).catch(error => { audit.issues.push('Video · ' + issue(error)); return []; });
        audit.folders = dirs.filter(f => f.isDirectory() && f.name.startsWith('bg_')).map(f => f.name);
        const media = await scanMedia(root);
        audit.details = [];
        for (const name of audit.folders) audit.details.push({ name, status: await explainFolder(root, name, media) });
        audit.effective = await realpath(root).catch(() => '');
        audit.index = !media.index ? 'Ausente' : media.index === 'unreadable_index' ? 'Ilegible' : 'Leído';
        audit.sources = media.sources.map(s => ({ appId: s.appId, id: s.id }));
        const indexList = media.index?.timelines ?? [];
        const indexMap = new Map(indexList.map(t => [t.timelineId + '|' + t.gameId, t]));
        for (const t of timelines) {
          const key = t.fileName.replace(/\.json$/i, '') + '|' + t.appId;
          const indexed = indexMap.get(key);
          indexMap.delete(key);
          const row = {
            appId: t.appId, file: t.fileName, indexed: indexed?.recordings.length ?? 0,
            matched: 0, stamp: t.date + t.time, state: null, problem: null
          };
          audit.rows.push(row);
          if (!numeric(t.appId)) { row.problem = 'App ID inválido'; skipped++; continue; }
          try {
            const { raw, bom } = await readTimeline(t.filePath);
            const clock = resolveTime(t, raw);
            const length = Number(raw.endtime) - Number(raw.starttime);
            const durationMs = [raw.starttime, raw.endtime].every(n => /^\d+$/.test(n) && Number.isSafeInteger(Number(n)))
              && length > 0 ? length : null;
            const id = fingerprint([root, t.accountId, t.appId, t.fileName]);
            let state;
            try { state = coverage(t, media, durationMs); } catch { state = 'mismatch'; }
            row.matched = indexed ? findMatchingMediaSources(t, media.index, media.sources).filter(x => x.mediaSource.appId === t.appId).length : 0;
            const count = raw.entries?.length ?? 0;
            Object.assign(row, clock, { bom, count, state, rawTime: /^\d{1,16}$/.test(raw.daterecorded) ? raw.daterecorded : null });
            group(t.accountId, t.appId).history.push({ id, stamp: clock.stamp, durationMs, state, count });
            nextSessions.set(id, { root, t });
          } catch (error) { row.problem = issue(error); skipped++; }
        }
        for (const t of indexMap.values()) {
          const file = t.timelineId + '.json';
          const match = /(\d{8})_(\d{6})\.json$/.exec(file);
          audit.rows.push({
            file, appId: t.gameId, indexed: t.recordings.length, matched: 0, state: null,
            stamp: match ? match[1] + match[2] : '', problem: 'En el índice, sin JSON coincidente'
          });
        }
        audit.rows.sort(byRecent);
      } catch (error) {
        audit.issues.push(issue(error));
        warnings.push('No se pudo leer una de las cuentas de Steam.');
      }
    }
    if (skipped) warnings.push('Sesiones ilegibles omitidas: ' + skipped + '.');
    // MP4 files can outlive their source timelines.
    try {
      for (const account of await folders(output)) {
        if (!account.isDirectory() || !numeric(account.name)) continue;
        for (const game of await folders(join(output, account.name))) {
          if (!game.isDirectory() || !numeric(game.name)) continue;
          const rows = await readClips(account.name, game.name, nextClips);
          if (rows.length) group(account.name, game.name).clips = rows;
        }
      }
    } catch { warnings.push('No se pudo completar la lectura de los MP4.'); }
    for (const p of accounts.values()) for (const item of p.library) {
      item.history.sort(byRecent);
    }
    lastRoot = steam;
    accountIds = [...accounts.keys()];
    for (const row of await profiles()) Object.assign(accounts.get(row.id), row);
    coverState = null;
    const entries = [], nextCovers = new Map();
    for (const id of games) entries.push(await gameInfo(id, steam, nextCovers));
    covers = nextCovers;
    dash.clear(); sessions = nextSessions; clips = nextClips; active = null;
    return { games: entries, profiles: [...accounts.values()], warnings, diagnosis };
  }

  async function inspect(sessionId, source = sessions.get(sessionId)) {
    if (!source) throw Error('Sesión desconocida. Actualiza la biblioteca.');
    const { root, t } = source;
    const [{ raw, bom }, media] = await Promise.all([readTimeline(t.filePath), scanMedia(root)]);
    const duration = Number(raw.endtime) - Number(raw.starttime);
    const ranges = [];
    const state = coverage(t, media, Number.isSafeInteger(duration) && duration > 0 ? duration : null, ranges);
    const durationMs = Number.isSafeInteger(duration) && duration > 0 ? duration : ranges.reduce((n, r) => Math.max(n, r[1]), 0);
    const rows = classifyTimeline(t, raw);
    const { multikills, streaks } = buildKillSequences(rows);
    const sync = createEventSynchronizer(t, media.indexes, media.sources);
    const counts = new Map();
    for (const { entry } of rows) counts.set(entry.id, (counts.get(entry.id) || 0) + 1);
    const events = new Map();
    function add(item, kind, timeMs, ids) {
      const id = fingerprint([sessionId, kind, timeMs, ids, item.endTimeMs ?? null, item.entry ?? null]);
      if (events.has(id)) return;
      const match = sync(item);
      const available = match.ok && timeMs >= 0 && timeMs < durationMs && timeMs + match.mediaEndMs - match.mediaStartMs < durationMs;
      const ok = available && Boolean(buildClipWindow(bounded({ durationMs }, { match, timeMs })));
      // Include only unambiguous original events that the batch parser can read.
      const key = item.entry?.id;
      const batchId = !bom && typeof key === 'string' && /^\d+$/.test(key) && counts.get(key) === 1 ? key : null;
      events.set(id, { id, batchId, kind, timeMs, count: ids.length, ok, reason: ok ? null : (match.reason || 'short'), match });
    }
    for (const e of rows) add(e, e.kind, e.timeMs, [e.entry.id]);
    for (const s of multikills) add(s, 'multikill', s.startTimeMs, s.eventIds);
    for (const s of streaks) add(s, 'streak', s.startTimeMs, s.eventIds);
    if (debug) console.log('[Sesión]', {
      appId: t.appId, state, durationMs, ranges,
      entradas: rows.length, seleccionables: [...events.values()].filter(e => e.ok).length
    });
    return { sessionId, events, t, sync, ranges, durationMs, state, sources: media.sources };
  }

  async function open(id) {
    dash.clear(); coverState = null; active = await inspect(id);
    return [...active.events.values()].map(({ match, batchId, ...item }) => {
      if (!item.ok) return item;
      const zero = item.timeMs - match.mediaStartMs;
      return {
        ...item, spanMs: match.mediaEndMs - match.mediaStartMs,
        bounds: [Math.max(0, zero + Math.ceil(match.availableStartMs)),
          Math.min(active.durationMs, zero + Math.floor(match.availableEndMs))]
      };
    });
  }

  function closeReview(id) {
    if (!active || active.sessionId !== id) return;
    if (coverState === active) coverState = null;
    active = null;
    dash.clear();
  }

  async function review(id) {
    const events = await open(id);
    const { ranges, durationMs, state } = active;
    return { events, ranges, durationMs, state };
  }

  // Use the selected session time without creating a Steam event.
  function manualPoint(state, atMs) {
    if (!Number.isSafeInteger(atMs) || !state.ranges.some(([a, b]) => a <= atMs && atMs < b))
      throw Error('El punto no tiene grabación.');
    const match = state.sync({ timeline: state.t, timeMs: atMs });
    return { id: 'manual-' + atMs, kind: 'manual', timeMs: atMs, match, ok: match.ok };
  }

  function bounded(state, event) {
    const m = event.match;
    const zero = event.timeMs - m.mediaStartMs;
    return { ...m, availableEndMs: Math.min(m.availableEndMs, state.durationMs - zero) };
  }

  // Return one image per request. The renderer never selects a DASH path.
  async function frame({ sessionId, index = 0, id, atMs }) {
    const state = active?.sessionId === sessionId ? active :
      coverState?.sessionId === sessionId ? coverState : await inspect(sessionId);
    if (sessions.has(sessionId)) coverState = state;
    if (!state.ranges.length || !Number.isSafeInteger(index)) return null;
    const targets = [...state.events.values()].filter(e => e.ok).sort((a, b) => a.timeMs - b.timeMs);
    const highlights = targets.filter(e => !['metadata', 'unknown'].includes(e.kind));
    const group = highlights.length ? highlights : targets;
    const singleRange = !group.length && state.ranges.length === 1;
    const count = singleRange ? Math.max(1, Math.min(4, Math.floor((state.ranges[0][1] - state.ranges[0][0]) / 10000))) :
      group.length || state.ranges.length;
    const i = ((index % count) + count) % count;
    let point;
    if (atMs !== undefined) point = manualPoint(state, atMs);
    else if (id !== undefined) point = state.events.get(id);
    else if (group.length) point = group[i];
    else {
      const [a, b] = state.ranges[singleRange ? 0 : i];
      const progress = singleRange ? (i + 0.5) / count : 0.5;
      point = manualPoint(state, Math.floor(a + (b - a) * progress));
    }
    if (!point?.ok) return null;
    const clip = buildClipWindow(bounded(state, point), { beforeMs: 0, afterMs: 600 });
    if (!clip) return null;
    return {
      plan: await dash.plan(state.sources, clip, true), index: i, count,
      id: point.id, timeMs: point.timeMs, kind: point.kind
    };
  }


  function calculate(state, request) {
    const { sessionId, id, beforeMs, afterMs } = request;
    if (!state || sessionId !== state.sessionId || ![beforeMs, afterMs].every(n => Number.isInteger(n) && n >= 0 && n <= 120000)
      || beforeMs + afterMs === 0) throw Error('Solicitud de recorte no válida.');
    const event = request.atMs === undefined ? state.events.get(id) : manualPoint(state, request.atMs);
    if (!event?.ok) throw Error('El evento ya no tiene audio y video continuos.');
    const target = bounded(state, event);
    // Anchor a streak longer than one minute at its first event.
    if (request.fromFirst && target.mediaEndMs - target.mediaStartMs >= 60000)
      target.mediaEndMs = target.mediaStartMs;
    const clip = buildClipWindow(target, { beforeMs, afterMs });
    if (!clip) throw Error('No hay duración suficiente.');
    if (debug) console.log('[Recorte]', { tipo: event.kind, posicionMs: event.timeMs, inicioMedio: clip.startMs, duracion: clip.durationMs });
    return { event, clip };
  }

  function preview(request) {
    const { event, clip } = calculate(active, request);
    const start = event.timeMs - (event.match.mediaStartMs - clip.startMs);
    return { start, end: start + clip.durationMs, length: clip.durationMs, trimmed: clip.trimmedBefore || clip.trimmedAfter };
  }

  async function validated(request, fresh, prior = calculate(active, request).clip) {
    // Steam may remove segments while the editor is open.
    const state = fresh ?? await inspect(request.sessionId);
    const { event, clip } = calculate(state, request);
    if (clip.recordingId !== prior.recordingId || clip.startMs !== prior.startMs ||
      clip.endMs !== prior.endMs || clip.offsetInPeriodMs !== prior.offsetInPeriodMs)
      throw Error('La grabación cambió. Vuelve a revisar la sesión.');
    return { event, clip, t: state.t };
  }

  // Recheck the catalog on open and export, then validate each file at read time.
  function play(request) {
    const { clip } = calculate(active, request);
    return dash.plan(active.sources, clip);
  }

  async function save(request) {
    return writeClip(await validated(request));
  }

  async function writeClip({ event, clip, t: { accountId, appId, date, time, filePath } }, stableName = false) {
    const dir = join(output, accountId, appId);
    await mkdir(dir, { recursive: true });
    // Match the naming scheme on develop to avoid duplicates after backend updates.
    const file = stableName && event.batchId
      ? accountId + '_' + basename(filePath, '.json') + '_event_' + event.batchId + '.mp4'
      : 'SH_' + date + time + '_' + event.kind + '_' + clip.durationMs + 'ms_' + randomUUID() + '.mp4';
    await exportHighlight(clip, join(dir, file));
    return file;
  }

  function validateRequests(requests) {
    if (!active || !Array.isArray(requests) || !requests.length ||
      requests.length > Math.max(1, active.events.size) ||
      requests.some(r => !r || typeof r.id !== 'string' || r.sessionId !== active.sessionId ||
        (requests.length > 1 && r.atMs !== undefined)) ||
      new Set(requests.map(r => r.id)).size !== requests.length)
      throw Error('Selección inválida.');
  }

  function previewMany(requests) {
    validateRequests(requests);
    return requests.map(preview);
  }

  async function saveMany(requests, progress = () => { }) {
    validateRequests(requests);
    // Capture the session before allowing navigation during a background export.
    const job = {
      source: sessions.get(active.sessionId), requests,
      expected: requests.map(r => calculate(active, r).clip)
    };
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./exportWorker.mjs', import.meta.url), {
        workerData: { output, job }
      });
      let result;
      worker.on('message', message => {
        if (message.results) result = message.results;
        else progress(message.done, message.total);
      });
      worker.once('error', reject);
      worker.once('exit', code => {
        if (code === 0 && result) resolve(result);
        else reject(Error('El proceso de exportación terminó antes de completar el lote.'));
      });
    });
  }

  async function runExport({ source, requests, expected }, progress) {
    const total = requests.length;
    const results = new Map();
    function finish(id, status, error) {
      if (results.has(id)) return;
      const row = { id, status, ok: status !== 'failed' };
      if (!row.ok) {
        if (debug) report('warn','export',error);
        const message = String(error?.message ?? error ?? '');
        if (/Unexpected (video|audio|MP4) duration/.test(message))
          row.reason = 'La duración del MP4 no coincide con el recorte solicitado. Ajusta Antes o Después y vuelve a intentarlo.';
        else if (/^La grabación cambió|^El evento ya no tiene|^missing_event$/.test(message))
          row.reason = 'La grabación cambió. Vuelve a revisar la sesión.';
        else row.reason = 'Comprueba la grabación, FFmpeg, FFprobe y el espacio disponible.';
      }
      results.set(id, row);
      progress(results.size, total);
    }
    const state = await inspect(requests[0].sessionId, source);
    if (total === 1) {
      const [r] = requests;
      try { await writeClip(await validated(r, state, expected[0])); finish(r.id, 'exported'); }
      catch (error) { finish(r.id, 'failed', error); }
      return [...results.values()];
    }

    const dir = join(output, state.t.accountId, state.t.appId);
    const exportBatch = await loadBatch();
    const groups = new Map(), individual = [];
    for (const [i, r] of requests.entries()) {
      try {
        const data = await validated(r, state, expected[i]);
        const { event, clip } = data;
        if (!exportBatch || !event.batchId) {
          individual.push([r.id, data]);
          continue;
        }
        // BatchExportService accepts one padding value per group. Clamp the end
        // to the session boundary if the last segment extends beyond it.
        const beforeMs = r.beforeMs;
        const afterMs = buildClipWindow(event.match, r).endMs === clip.endMs
          ? r.afterMs : clip.endMs - event.match.mediaEndMs;
        const key = beforeMs + ',' + afterMs;
        if (!groups.has(key)) groups.set(key, { padding: { beforeMs, afterMs }, ids: new Map() });
        groups.get(key).ids.set(event.batchId, r.id);
      } catch (error) { finish(r.id, 'failed', error); }
    }
    for (const { padding, ids } of groups.values()) {
      try {
        await exportBatch(
          state.t.filePath,
          [...ids.keys()],
          dir,
          (item, done, total) => {

            if (debug) {
              console.info(
                "[BATCH REAL]",
                done, "/", total,
                item.status
              );
            }

            finish(ids.get(item.id), item.status, item.reason);
          },
          padding
        );
      } catch (error) {
        for (const id of ids.values()) finish(id, 'failed', error);
      }
    }
    // Process streaks without native IDs and older backends one FFmpeg job at a time.
    for (const [id, data] of individual) {
      if (debug) {
    console.info(
        "[DIRECTO]",
        data.event.kind
    );
}
      try { await writeClip(data, true); finish(id, 'exported'); }
      catch (error) {
        if (data.event.batchId && error.code === 'EEXIST') finish(id, 'exists');
        else finish(id, 'failed', error);
      }
    }
    return requests.map(r => results.get(r.id));
  }

  async function thumbnail(id) {
    const path = clips.get(id);
    if (!path || !thumbnails) return null;
    const bytes = await thumbnails.clip(path).catch(() => null);
    return clips.get(id) === path ? bytes : null;
  }

  async function movie(id) {
    const path = clips.get(id);
    if (!path || !(await lstat(path)).isFile()) throw Error('El MP4 ya no está disponible.');
    return pathToFileURL(path).href;
  }
  return { catalog, profiles, open, review, closeReview, frame, preview, play, segment: dash.read, release: dash.release, save, previewMany, saveMany, runExport, exportedClips, movie, thumbnail, card };
}
