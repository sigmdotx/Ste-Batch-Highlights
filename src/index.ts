import { report } from "./services/RuntimeLog.js";
import { discoverGameTimelines } from './services/GameRecordingDiscovery.js';
import { dirname } from "node:path";
import { detectSteamInstallPath, discoverRecordingPaths } from './services/SteamPathResolver.js';
import { syncGameMetadata } from './services/MetadataService.js';
import { parseTimeline } from './services/TimelineParser.js';
import { discoverRecordingMediaSources } from './services/RecordingCatalogService.js';
import { findMatchingMediaSources } from './services/RecordingSessionService.js';
import { readRecordingIndex } from './services/RecordingIndexService.js';
import { analyzeTrackAvailability, buildMediaRanges } from './services/RecordingAvailabilityService.js';

import type { RecordingTimeline } from './models/RecordingTimeline.js';
import type { RawTimeline } from './schemas/RawTimelineSchema.js';
import type { SteamRecordingIndex } from './models/SteamRecordingIndex.js';

async function main() {
    const steamPath = await detectSteamInstallPath();
    if (!steamPath) {
        console.log("Steam is not installed or the path could not be detected.");
        return;
    }

    const recordingPaths = await discoverRecordingPaths(steamPath);
    const indexesByRoot = new Map<string, SteamRecordingIndex>();
    for (const recordingRoot of recordingPaths) {
        const index = await readRecordingIndex(recordingRoot);


        if (index !== null) {
            console.log("Timelines devueltas:", index.timelines.length);
            indexesByRoot.set(recordingRoot, index);
            const recordingsCount = index.timelines.reduce(
                (total, timeline) => total + timeline.recordings.length,
                0
            );

            console.log("Grabaciones asociadas:", recordingsCount);
        }

    }
    ///
    const mediaSources = await discoverRecordingMediaSources(recordingPaths);
    console.log(`Recording sources found: ${mediaSources.length}`);
    //
    console.table(
        mediaSources.map(source => ({
            appId: source.appId,

            resolution: source.video
                ? `${source.video.width ?? '?'}x${source.video.height ?? '?'}`
                : 'Unknown',

            codec: source.video?.codec ?? 'Unknown',

            firstSegment: source.video?.firstSegment,
            lastSegment: source.video?.lastSegment,

            videoSegments: source.video?.segmentCount ?? 0,
            audioSegments: source.audio?.segmentCount ?? 0,

            missingVideoSegments:
                source.video?.missingSegments ?? 0,

            periods: source.periodCount,

            declaredDurationSec:
                source.declaredDurationMs !== null
                    ? source.declaredDurationMs / 1000
                    : null
        }))
    );
    ///
    const timelines = await discoverGameTimelines(recordingPaths);
    console.table(timelines.map(timeline => ({
        appId: timeline.appId,
        date: timeline.date,
        time: timeline.time
    }))
    );
    const parsedTimelines: {
        recording: RecordingTimeline,
        raw: RawTimeline
    }[] = [];


    for (const timeline of timelines) {
        try {

            const rawTimeline = await parseTimeline(timeline.filePath);
            console.log("Game ID:", timeline.appId);
            console.log("Duration (ms):", Number(rawTimeline.endtime) - Number(rawTimeline.starttime));
            console.log("Events:", rawTimeline.entries?.length ?? 0);
            parsedTimelines.push({
                recording: timeline,
                raw: rawTimeline
            });

        } catch (error) {
            report("warn", "timeline", error);
        }
    }



    for (const timeline of timelines) {


        const recordingRoot = dirname(dirname(timeline.filePath));

        const index = indexesByRoot.get(recordingRoot) ?? null;

        const matches = findMatchingMediaSources(
            timeline,
            index,
            mediaSources
        );

        for (const match of matches) {
            const { indexedRecording, mediaSource } = match
            const indexedPeriodStartMs = indexedRecording.startOffsetMs - indexedRecording.recordingZeroTimelineOffsetMs;
            console.log({
                startOffsetMs: indexedRecording.startOffsetMs,
                periodStartMs: mediaSource.periodStartMs,
                indexedPeriodStartMs,
                recordingZeroTimelineOffsetMs:
                    indexedRecording.recordingZeroTimelineOffsetMs,
                periodDifferenceMs:
                    mediaSource.periodStartMs - indexedPeriodStartMs,
                declaredDurationMs: mediaSource.declaredDurationMs,
                indexedDurationMs: indexedRecording.durationMs
            });

            for (const trackType of ["video", "audio"] as const) {
                const track = mediaSource[trackType];
                const availability = analyzeTrackAvailability(trackType, track);

                console.log("Track:", trackType);
                console.log("Availability:", availability);
                if (track === null) continue;
                try {

                    const mediaRanges = buildMediaRanges(
                        availability.segmentRanges,
                        track.startNumber,
                        track.segmentDurationMs,
                        mediaSource.periodStartMs,
                        mediaSource.videoDirectory
                    );

                    console.table(mediaRanges.map(({ sourceDirectory, ...range }) => range));

                } catch (error) {

                    report("warn", "ranges", error);
                }
            }
        }

    }



    const uniqueAppIds = [...new Set(parsedTimelines.map(item => item.recording.appId))];
    const games = await syncGameMetadata(uniqueAppIds);
    console.log("Games synchronized:", games.length);



}

main().catch(error => {
    report("error", "catalog", error);
    process.exitCode = 1;
});
