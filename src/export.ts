import { report } from "./services/RuntimeLog.js";
import { exportClip } from "./services/RecordingExportService.js";

async function main(): Promise<void> {
    const [manifest, output, seconds = "6", ...extra] = process.argv.slice(2);
    if (!manifest || !output || extra.length || !/^\d+(\.\d{1,3})?$/.test(seconds)) {
        throw new Error('Uso: npm run export -- "session.mpd" "clip.mp4" [segundos]');
    }
    const result = await exportClip(manifest, output, Math.round(Number(seconds) * 1000));
    console.log("MP4 verificado.");
    console.log("Duración (s):", result.format.duration);
    console.table(result.streams.map(stream => ({
        pista: stream.codec_type,
        codec: stream.codec_name,
        paquetes: stream.nb_read_packets,
        inicio: stream.start_time,
        duracion: stream.duration
    })));
}

try {
    await main();
} catch (error) {
    report("error", "export", error);
    process.exitCode = 1;
}
