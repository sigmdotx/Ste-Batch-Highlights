import { report } from "./RuntimeLog.js";

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readManifest } from '../utils/readManifest.js'
import { asNode,asArray,attr } from '../utils/xmlUtils.js';
import type { RecordingMediaSource, RecordingMediaTrack } from '../models/RecordingMediaSource.js';
import type { XmlNode } from '../utils/xmlUtils.js';


// Convert ISO 8601 durations in the MPD to milliseconds.
function parseDuration(value: string | null): number | null {
    if (!value) return null;

    const match = value.match(
        /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/
    );

    if (!match) return null;

    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);

    return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

// Inspect one audio or video track.
function inspectTrack( period: XmlNode, type: 'video' | 'audio', files: string[] ): RecordingMediaTrack | null {

    const adaptations = asArray(period.AdaptationSet);

    for (const item of adaptations) {
        const adaptation = asNode(item);
        if (!adaptation) continue;

        const representation = asNode(
            asArray(adaptation.Representation)[0]
        );

        if (!representation) continue;

        const contentType =
            attr(adaptation, 'contentType') ??
            attr(representation, 'mimeType')?.split('/')[0];

        if (contentType !== type) continue;

        const representationId = attr(representation, 'id');
        if (representationId === null) continue;

        const template = asNode(
            representation.SegmentTemplate ??
            adaptation.SegmentTemplate
        );

        if (!template) continue;

        const startNumber = Number(
            attr(template, 'startNumber') ?? '1'
        );

        const timescale = Number(
            attr(template, 'timescale') ?? '1'
        );

        const duration = Number(
            attr(template, 'duration')
        );

        const segmentDurationMs =
            Number.isFinite(duration) && timescale > 0
                ? duration * 1000 / timescale
                : null;

        const prefix = `chunk-stream${representationId}-`;

        const numbers = files
            .filter(name =>
                name.startsWith(prefix) &&
                name.endsWith('.m4s')
            )
            .map(name => name.slice(prefix.length, -4))
            .filter(value => /^\d+$/.test(value))
            .map(Number)
            .sort((a, b) => a - b);

        const uniqueNumbers = [...new Set(numbers)];

        const firstSegment = uniqueNumbers[0] ?? null;
        const lastSegment = uniqueNumbers.at(-1) ?? null;

        const missingSegments =
            firstSegment !== null && lastSegment !== null
                ? lastSegment - firstSegment + 1
                    - uniqueNumbers.length
                : 0;

        const width = Number(attr(representation, 'width'));
        const height = Number(attr(representation, 'height'));
        const bandwidth = Number(
            attr(representation, 'bandwidth')
        );

        return {
            representationId,
            codec: attr(representation, 'codecs') ?? 'unknown',
            bandwidthBps: Number.isFinite(bandwidth) && bandwidth > 0
                ? bandwidth : null,

            ...(Number.isFinite(width) && width > 0
                ? { width } : {}),

            ...(Number.isFinite(height) && height > 0
                ? { height } : {}),

            startNumber,
            segmentDurationMs,

            firstSegment,
            lastSegment,
            segmentCount: uniqueNumbers.length,
            missingSegments,
            segmentNumbers: uniqueNumbers
        };
    }

    return null;
}

// Discover Steam media sources.
export async function discoverRecordingMediaSources( recordingPaths: string[] ): Promise<RecordingMediaSource[]> {

    const results: RecordingMediaSource[] = [];

    for (const recordingRoot of recordingPaths) {
        const videoRoot = join(recordingRoot, 'video');

        let directories;

        try {
            directories = await readdir(videoRoot, {
                withFileTypes: true
            });
        } catch (error) {
            // Steam may create gamerecordings before the account has any video.
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                continue;
            }
            report("warn", "video", error);
            continue;
        }

        for (const entry of directories) {
            if (!entry.isDirectory()) continue;

            const match = entry.name.match(
                /^bg_(\d+)_(\d{8})_(\d{6})$/
            );

            if (!match) continue;

            const appId = match[1];
            if (appId === undefined){ continue; }
            const videoDirectory = join(videoRoot, entry.name);
            const manifestPath = join(
                videoDirectory,
                'session.mpd'
            );

            try {
                const files = await readdir(videoDirectory);

                // Skip empty folders and folders without a manifest.
                if (!files.includes('session.mpd')) {
                    continue;
                }

                const document = asNode(await readManifest(manifestPath));
                const mpd = asNode(document?.MPD);

                if (!mpd) {
                    throw new Error('Invalid MPD document');
                }

                const periods = asArray(mpd.Period);

                // The MVP supports a single Period per folder.
                if (periods.length !== 1) {
                    report("warn", "period");
                    continue;
                }

                const period = asNode(periods[0]);

                if (!period) continue;

                const source: RecordingMediaSource = {
                    id: entry.name,
                    appId,

                    recordingRoot,
                    videoDirectory,
                    manifestPath,

                    periodCount: periods.length,

                    periodStartMs:
                        parseDuration(attr(period, 'start')) ?? 0,

                    declaredDurationMs: parseDuration(
                        attr(mpd, 'mediaPresentationDuration')
                    ),

                    video: inspectTrack(period, 'video', files),
                    audio: inspectTrack(period, 'audio', files)
                };

                results.push(source);

            } catch (error) {
                report("warn", "manifest", error);
            }
        }
    }

    return results;
}
 