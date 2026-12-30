import type { RecordingMediaTrack } from "../models/RecordingMediaSource.js";
import type { TrackAvailability } from "../models/RecordingAvailability.js";
import type { SegmentRange } from "../models/SegmentRange.js";
import type { MediaRange } from "../models/MediaRange.js";

export function analyzeTrackAvailability(trackType: "video" | "audio", track: RecordingMediaTrack | null): TrackAvailability {

    if (track === null) {
        return {
            track: trackType,
            firstSegment: null,
            lastSegment: null,
            availableSegments: 0,
            missingInternalSegments: 0,
            missingBeforeFirstFromManifest: null,
            segmentRanges: []
        };
    }

    let missingBeforeFirstFromManifest: number | null = null;

    if (track.firstSegment !== null && track.firstSegment >= track.startNumber) {
        missingBeforeFirstFromManifest = track.firstSegment - track.startNumber;
    }

    const segmentRanges: SegmentRange[] = buildSegmentRanges(track.segmentNumbers);

    return {
        track: trackType,
        firstSegment: track.firstSegment,
        lastSegment: track.lastSegment,
        availableSegments: track.segmentCount,
        missingInternalSegments: track.missingSegments,
        missingBeforeFirstFromManifest,
        segmentRanges
    };


}

export function buildSegmentRanges(segmentNumbers: readonly number[]): SegmentRange[] {

    const segmentRanges: SegmentRange[] = [];


    if (segmentNumbers.length === 0) {
        return segmentRanges;
    }

    if (segmentNumbers[0] === undefined) {
        return segmentRanges;
    }

    let firstSegment: number = segmentNumbers[0];
    let lastSegment: number = segmentNumbers[0];

    for (let i = 0; i < segmentNumbers.length; i++) {

        const currentSegment = segmentNumbers[i];

        if (currentSegment === undefined) {
            throw new Error(`error in data  index ${i}`);
        }

        lastSegment = currentSegment;


        if (i + 1 === segmentNumbers.length) { // [1 === 1]
            segmentRanges.push({
                firstSegment,
                lastSegment
            });
            break;
        }

        const nextSegment = segmentNumbers[i + 1];

        if (nextSegment === undefined) {
            throw new Error(`error in data  index ${i + 1}`);
        }

        const diff = nextSegment - currentSegment;

        if (diff !== 1) {


            segmentRanges.push({
                firstSegment,
                lastSegment
            });
            firstSegment = nextSegment;
        }


    }
    return segmentRanges;
}
/**
 * Converts consecutive segment ranges into nominal media time ranges.
 * startMs is inclusive and endMs is exclusive.
 * Does not apply the declared recording duration or validate actual media timestamps.
 */
export function buildMediaRanges(segmentRanges: readonly SegmentRange[], startNumber: number, segmentDurationMs: number | null, periodStartMs: number, sourceDirectory: string): MediaRange[] {
    if (segmentRanges.length === 0) { // The caller already checked for null.
        return [];
    }
    if (segmentDurationMs === null || segmentDurationMs <= 0 || !Number.isFinite(segmentDurationMs)) {
        throw Error("invalid segmentDurationMs")
    }
    if (!Number.isSafeInteger(startNumber) || startNumber < 1) {
        throw new Error("Invalid start number");
    }

    if (!Number.isFinite(periodStartMs) || periodStartMs < 0) {
        throw new Error("Invalid period start");
    }


    return segmentRanges.map((segmentRange) => {
        const { firstSegment, lastSegment } = segmentRange;
        if (lastSegment < firstSegment) {
            throw new Error("Invalid segment range");
        }
        if ( !Number.isSafeInteger(firstSegment) || !Number.isSafeInteger(lastSegment)) {
            throw new Error("Invalid segment identifiers");
        }
        if (startNumber > firstSegment) {
            throw new Error("Invalid startNumber");
        }
        const startMs = periodStartMs + (firstSegment - startNumber) * segmentDurationMs;
        const endMs = periodStartMs + (lastSegment - startNumber + 1) * segmentDurationMs;
        return {
            startMs,
            endMs,
            sourceDirectory,
            firstSegment,
            lastSegment
        }
    });

}