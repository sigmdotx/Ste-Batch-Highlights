import { RawFFprobeSchema, type RawFFprobe } from "../schemas/RawFFprobeSchema.js";
import { runProcess } from "./MediaProcessService.js";

export function buildFFprobeArgs(manifestPath: string): string[] {

    return [
        "-v", "error",
        "-protocol_whitelist", "file",
        "-f", "dash",
        "-read_intervals", "%+#200",
        "-count_packets",
        "-show_streams",
        "-show_format",
        "-of", "json",
        manifestPath
    ];

}

export async function runFFprobe(manifestPath: string): Promise<string> {
    const { stdout } = await runProcess("ffprobe", buildFFprobeArgs(manifestPath), 30_000);
    return stdout;
}

export function parseFFprobeOutput(output: string): RawFFprobe {
    const metadata: unknown = JSON.parse(output);
    return RawFFprobeSchema.parse(metadata);
}

// Inspects a local DASH manifest, sampling up to 200 packets across all tracks.
export async function probeMedia(manifestPath: string): Promise<RawFFprobe> {
    return parseFFprobeOutput(await runFFprobe(manifestPath));
}

// Probe every packet in the exported file. The 200-packet DASH sample is for discovery only.
export async function probeMp4(path: string): Promise<RawFFprobe> {
    const { stdout, stderr } = await runProcess("ffprobe", [
        "-v", "error", "-protocol_whitelist", "file",
        "-count_packets", "-show_streams", "-show_format", "-of", "json", path
    ], 60_000);
    if (stderr.trim()) throw new Error(stderr.trim());
    const metadata = parseFFprobeOutput(stdout);
    if (!metadata.format.format_name.split(",").includes("mp4")) {
        throw new Error("Expected an MP4 container");
    }
    return metadata;
}
