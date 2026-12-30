import { constants } from "node:fs";
import { copyFile, lstat, mkdtemp, rm } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";

import type { RawFFprobe } from "../schemas/RawFFprobeSchema.js";
import type { ClipWindow } from "./ClipWindowService.js";

import { assertClipDuration, renderDashToMp4 } from "./FFmpegService.js";
import { probeMp4 } from "./FFprobeService.js";
import { withTemporaryManifest } from "./ManifestAdapterService.js";

function verifyTracks(metadata: RawFFprobe, durationMs: number): void {
    // Stream copy cuts at packet boundaries. Allow for the last frame and AAC padding.
    const toleranceMs = Math.min(100, durationMs / 2);
    const containerMs = Number(metadata.format.duration) * 1000;
    if (!Number.isFinite(containerMs) || Math.abs(containerMs - durationMs) > toleranceMs) {
        throw new Error(`Unexpected MP4 duration: ${containerMs} ms, expected ${durationMs} ms`);
    }
    for (const type of ["video", "audio"]) {
        const track = metadata.streams.find(stream => stream.codec_type === type);
        if (!track || !(Number(track.nb_read_packets) > 0)) {
            throw new Error(`No ${type} packets in exported clip`);
        }
        const actualMs = Number(track.duration) * 1000;
        if (!Number.isFinite(actualMs) || Math.abs(actualMs - durationMs) > toleranceMs) {
            throw new Error(`Unexpected ${type} duration: ${actualMs} ms, expected ${durationMs} ms`);
        }
    }
}

// Duration is relative to the first available fragment, even when Period starts after zero.
export function exportClip(
    manifestPath: string,
    outputPath: string,
    durationMs: number
): Promise<RawFFprobe> {

    return publish(
        manifestPath,
        outputPath,
        durationMs
    );
}

export async function exportHighlight(
    clip: ClipWindow,
    outputPath: string
): Promise<RawFFprobe> {

    const {
        manifestPath,
        startMs,
        endMs,
        durationMs,
        offsetInPeriodMs
    } = clip;

    if (
        !Number.isSafeInteger(startMs) ||
        !Number.isSafeInteger(endMs) ||
        !Number.isFinite(offsetInPeriodMs) ||
        offsetInPeriodMs < 0 ||
        offsetInPeriodMs > startMs ||
        endMs - startMs !== durationMs
    ) {
        throw new RangeError(
            "Invalid clip window"
        );
    }

    return publish(
        manifestPath,
        outputPath,
        durationMs,
        startMs,
        offsetInPeriodMs
    );
}

async function publish(
    manifestPath: string,
    outputPath: string,
    durationMs: number,
    startMs?: number,
    offsetMs = 0
): Promise<RawFFprobe> {

    const destination = resolve(outputPath);

    if (extname(destination).toLowerCase() !== ".mp4") {
        throw new Error(
            "Expected an .mp4 output path"
        );
    }

    assertClipDuration(durationMs);

    const existing = await lstat(destination)
        .catch((error: NodeJS.ErrnoException) => {

            if (error.code === "ENOENT") {
                return null;
            }

            throw error;
        });

    if (existing) {

        throw Object.assign(
            new Error(
                `Output already exists: ${destination}`
            ),
            {
                code: "EEXIST"
            }
        );
    }

    const staging = await mkdtemp(
        join(
            dirname(destination),
            ".steam-export-"
        )
    );

    const clip = join(
        staging,
        "clip.mp4"
    );

    try {

        await withTemporaryManifest(
            manifestPath,

            path => renderDashToMp4(
                path,
                clip,
                durationMs,
                startMs
            ),

            durationMs,
            offsetMs
        );

        const metadata = await probeMp4(clip);

        verifyTracks(
            metadata,
            durationMs
        );

        await copyFile(
            clip,
            destination,
            constants.COPYFILE_EXCL
        );

        metadata.format.filename = destination;

        return metadata;

    } finally {

        await rm(staging, {
            recursive: true,
            force: true
        });
    }
}