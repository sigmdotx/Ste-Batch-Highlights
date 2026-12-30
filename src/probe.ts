import { report } from "./services/RuntimeLog.js";
import { resolve } from "node:path";
import { stat } from "node:fs/promises";

import { discoverRecordingMediaSources } from "./services/RecordingCatalogService.js";
import { probeRecording } from "./services/RecordingProbeService.js";
import { detectSteamInstallPath, discoverRecordingPaths } from "./services/SteamPathResolver.js";

async function findCandidates(): Promise<string[]> {
    const steam = await detectSteamInstallPath();
    if (!steam) throw new Error("Indica la ruta a session.mpd con npm run probe -- <ruta>.");

    const roots = await discoverRecordingPaths(steam);
    const sources = await discoverRecordingMediaSources(roots);
    const candidates = [];
    for (const source of sources) {
        if (!source.video?.segmentCount || !source.audio?.segmentCount) continue;
        try {
            const { mtimeMs } = await stat(source.manifestPath);
            candidates.push({ path: source.manifestPath, mtimeMs });
        } catch (error) {
            // Steam may rotate a recording between discovery and probing.
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    }

    return candidates.sort((a, b) => b.mtimeMs - a.mtimeMs).map(item => item.path);
}

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    if (args.length > 1) throw new Error('Uso: npm run probe -- "ruta a session.mpd"');
    const paths = args[0] ? [resolve(args[0])] : await findCandidates();
    if (paths.length === 0) throw new Error("Steam no tiene grabaciones disponibles con audio y video.");

    for (const path of paths) {
        try {
            const { streams, format } = await probeRecording(path);
            for (const type of ["video", "audio"]) {
                if (!streams.some(s => s.codec_type === type && Number(s.nb_read_packets) > 0)) {
                    throw new Error(`Sin paquetes de ${type} en la muestra.`);
                }
            }
            console.log("Formato:", format.format_name, "| Duración según FFprobe (s):", format.duration ?? "?");
            console.table(streams.map(s => ({
                pista: s.index,
                tipo: s.codec_type,
                codec: s.codec_name,
                inicioSegundos: s.start_time,
                paquetes: s.nb_read_packets
            })));
            console.log("Muestra verificada con audio y video.");
            return;
        } catch (error) {
            if (paths.length === 1) throw error;
            report("warn", "probe", error);
        }
    }
    throw new Error("Ninguna grabación devolvió paquetes de audio y video.");
}

try {
    await main();
} catch (error) {
    report("error", "probe", error);
    process.exitCode = 1;
}
