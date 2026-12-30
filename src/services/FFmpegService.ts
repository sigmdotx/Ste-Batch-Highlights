import { isUnavailable, runProcess } from "./MediaProcessService.js";

export async function checkDashSupport(): Promise<boolean> {
    try {
        const { stdout } = await runProcess("ffmpeg", ["-hide_banner", "-demuxers"], 5000);
        return /^\s*D\s+dash\s/m.test(stdout);
    } catch (error) {
        if (isUnavailable(error)) return false;
        throw error;
    }
}

export function assertClipDuration(durationMs: number): void {
    if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
        throw new RangeError("Expected a positive clip duration in milliseconds");
    }
}

export function buildFFmpegArgs( manifestPath: string, outputPath: string, durationMs: number, startMs?: number ): string[] {

    assertClipDuration(durationMs);

    if (
        startMs !== undefined &&
        (
            !Number.isSafeInteger(startMs) ||
            startMs < 0
        )
    ) {
        throw new RangeError("Invalid media start");
    }

    const copy = startMs === undefined;

    return [
        "-nostdin",
        "-v", "error",
        "-xerror",
        "-n",

        ...(copy ? [] : [
            "-filter_threads", "1",
            "-threads:v", "2",
            "-copyts"
        ]),

        "-protocol_whitelist", "file",
        "-f", "dash",

        "-analyzeduration", "250000",

        "-i", manifestPath,

        ...(copy ? [] : [
            "-ss", String(startMs / 1000)
        ]),

        "-t", String(durationMs / 1000),

        "-map", "0:v:0",
        "-map", "0:a:0",

        ...(copy
            ? [
                "-c", "copy"
            ]
            : [
                "-c:v", "libx264",
                "-threads:v", "3",
                "-preset", "veryfast",
                "-crf", "18",

                "-pix_fmt", "yuv420p",

                "-enc_time_base:v", "1:90000",
                "-fps_mode:v", "vfr",

                "-c:a", "aac",
                "-b:a", "192k"
            ]
        ),

        "-movflags", "+faststart",

        "-f", "mp4",

        outputPath
    ];
}

export async function renderDashToMp4( manifestPath: string, outputPath: string, durationMs: number, startMs?: number): Promise<void> {

    const args = buildFFmpegArgs(
        manifestPath,
        outputPath,
        durationMs,
        startMs
    );

    const { stderr } = await runProcess(
        "ffmpeg",
        args,
        startMs === undefined
            ? 120_000
            : 600_000
    );

    if (stderr.trim()) {
        throw new Error(stderr.trim());
    }
}

export function copyDashToMp4(input: string, output: string, durationMs: number): Promise<void> {

    return renderDashToMp4(
        input,
        output,
        durationMs
    );
}