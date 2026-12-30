import { dirname } from "node:path";
import type { RecordingMediaSource } from "../models/RecordingMediaSource.js";
import type { RecordingTimeline } from "../models/RecordingTimeline.js";
import type { MatchedRecording } from "../models/MatchedRecording.js";
import type { SteamIndexedRecording, SteamRecordingIndex } from "../models/SteamRecordingIndex.js";


export function findMediaSourceForRecording(recording: SteamIndexedRecording, recordingRoot: string, mediaSources: RecordingMediaSource[]): RecordingMediaSource | undefined {

    return mediaSources.find(source =>
        source.id === recording.recordingId &&
        source.recordingRoot === recordingRoot
    );
}

export function findMatchingMediaSources(recording: RecordingTimeline, index: SteamRecordingIndex | null, mediaSources: RecordingMediaSource[]): MatchedRecording[] {

    if (index === null) {
        return [];
    }

    const recordingRoot = dirname(dirname(recording.filePath));
    const timelineId = recording.fileName.replace(/\.json$/i, "");

    const indexedTimeline = index.timelines.find(timeline =>
        timeline.timelineId === timelineId &&
        timeline.gameId === recording.appId
    );

    if (indexedTimeline == undefined){
        return [];
    }

    const matches: MatchedRecording[] = [];

    for (const indexedRecording of indexedTimeline.recordings) {

    const mediaSource = findMediaSourceForRecording(
        indexedRecording,
        recordingRoot,
        mediaSources
    );
    

    if (mediaSource !== undefined) {
        matches.push({
            indexedRecording:indexedRecording,
            mediaSource:mediaSource
        })
    }
}

    return matches;
}