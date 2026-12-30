import { basename, dirname } from "node:path";
import type { RecordingMediaSource, RecordingMediaTrack } from "../models/RecordingMediaSource.js";
import type { RecordingTimeline } from "../models/RecordingTimeline.js";
import type { SteamRecordingIndex } from "../models/SteamRecordingIndex.js";
import type { KillSequence } from "./KillSequenceService.js";
import type { TimelineEvent } from "./TimelineEventService.js";
import { buildMediaRanges, buildSegmentRanges } from "./RecordingAvailabilityService.js";
import { findMatchingMediaSources } from "./RecordingSessionService.js";

type Target = TimelineEvent | KillSequence;
export type IndexState =
    | SteamRecordingIndex
    | "unreadable_index";

type SyncFailure =
    | "wrong_timeline"
    | "invalid_time"
    | "missing_index"
    | "unreadable_index"
    | "no_recording"
    | "outside_recording"
    | "timing_mismatch"
    | "no_continuous_av";

export type SynchronizationResult =
    | { ok: false; reason: SyncFailure }
    | {
        ok: true;
        recordingId: string;
        manifestPath: string;
        mediaStartMs: number;
        mediaEndMs: number;
        offsetInPeriodMs: number;
        availableStartMs: number;
        availableEndMs: number;
        video: { firstSegment: number; lastSegment: number };
        audio: { firstSegment: number; lastSegment: number };
    };

function prepareTrack(source: RecordingMediaSource, track: RecordingMediaTrack | null) {
    if (!track) return null;
    const { startNumber, segmentDurationMs, segmentNumbers } = track;
    if (!Number.isSafeInteger(startNumber) || startNumber < 1 ||
        segmentDurationMs === null || !Number.isFinite(segmentDurationMs) || segmentDurationMs <= 0) {
        return null;
    }

    // Older fragments may still be on disk after Steam advances the period.
    const numbers = segmentNumbers.filter(n => Number.isSafeInteger(n) && n >= startNumber);
    const ranges = buildMediaRanges(
        buildSegmentRanges(numbers), startNumber, segmentDurationMs,
        source.periodStartMs, source.videoDirectory
    );

    const segmentAt = (ms: number) =>
        startNumber + Math.floor((ms - source.periodStartMs) / segmentDurationMs);

    return (start: number, end: number) => {
        // Both kills must be present, including the last one. Range ends are exclusive.
        const range = ranges.find(r => r.startMs <= start && end < r.endMs);
        if (!range) return null;
        return {
            range,
            segments: { firstSegment: segmentAt(start), lastSegment: segmentAt(end) }
        };
    };
}

// Build once per timeline. No filesystem reads or FFmpeg calls per event.
export function createEventSynchronizer(
    timeline: RecordingTimeline,
    indexesByRoot: ReadonlyMap<string, IndexState>,
    sources: RecordingMediaSource[]
) {
    const root = dirname(dirname(timeline.filePath));

    const state = indexesByRoot.get(root);

    const index =
        state === "unreadable_index"
            ? null
            : state ?? null;
    const recordings = findMatchingMediaSources(timeline, index, sources)
        .filter(({ mediaSource }) => mediaSource.appId === timeline.appId)
        .map(({ indexedRecording, mediaSource }) => {
            const { startOffsetMs, recordingZeroTimelineOffsetMs } = indexedRecording;
            const period = mediaSource.periodStartMs;
            const aligned = mediaSource.periodCount === 1 && Number.isFinite(period) && period >= 0 &&
                Math.abs(startOffsetMs - recordingZeroTimelineOffsetMs - period) <= 1;
            return {
                indexedRecording, mediaSource, aligned,
                video: aligned ? prepareTrack(mediaSource, mediaSource.video) : null,
                audio: aligned ? prepareTrack(mediaSource, mediaSource.audio) : null
            };
        });

    return function synchronize(target: Target): SynchronizationResult {
        const other = target.timeline;
        if (other.accountId !== timeline.accountId || other.appId !== timeline.appId ||
            other.filePath !== timeline.filePath || other.fileName !== timeline.fileName ||
            basename(dirname(root)) !== timeline.accountId) {
            return { ok: false, reason: "wrong_timeline" };
        }

        const start = "timeMs" in target ? target.timeMs : target.startTimeMs;
        const end = "timeMs" in target ? target.timeMs : target.endTimeMs;
        if (start === null || end === null || !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(end) || start < 0 || end < start) {
            return { ok: false, reason: "invalid_time" };
        }
        if (state === "unreadable_index") {
            return {
                ok: false,
                reason: state
            };
        }

        if (!index) {
            return {
                ok: false,
                reason: "missing_index"
            };
        }
        if (!recordings.length) return { ok: false, reason: "no_recording" };

        let reason: SyncFailure = "outside_recording";
        for (const candidate of recordings) {
            const { indexedRecording, mediaSource, aligned } = candidate;
            const { startOffsetMs, durationMs, recordingZeroTimelineOffsetMs: zero } = indexedRecording;
            if (start < startOffsetMs || end >= startOffsetMs + durationMs) continue;
            if (!aligned) {
                if (reason === "outside_recording") reason = "timing_mismatch";
                continue;
            }

            const mediaStartMs = start - zero;
            const mediaEndMs = end - zero;
            const { periodStartMs, declaredDurationMs } = mediaSource;
            // Steam's shortened MPDs declare the retained duration, even with a shifted period.
            const limit = Math.min(
                startOffsetMs - zero + durationMs,
                periodStartMs + (declaredDurationMs ?? Infinity)
            );
            if (mediaStartMs < periodStartMs || mediaEndMs >= limit) continue;

            const video = candidate.video?.(mediaStartMs, mediaEndMs);
            const audio = candidate.audio?.(mediaStartMs, mediaEndMs);
            if (!video || !audio) {
                reason = "no_continuous_av";
                continue;
            }
            return {
                ok: true,
                recordingId: mediaSource.id,
                manifestPath: mediaSource.manifestPath,
                mediaStartMs, mediaEndMs,
                offsetInPeriodMs: mediaStartMs - periodStartMs,
                availableStartMs: Math.max(startOffsetMs - zero, video.range.startMs, audio.range.startMs),
                availableEndMs: Math.min(limit, video.range.endMs, audio.range.endMs),
                video: video.segments,
                audio: audio.segments
            };
        }
        return { ok: false, reason };
    };
}
