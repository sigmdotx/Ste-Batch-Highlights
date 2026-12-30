import { join } from "node:path";
import type { RecordingTimeline } from "../../src/models/RecordingTimeline.js";
import type { SteamRecordingIndex } from "../../src/models/SteamRecordingIndex.js";
import type { RecordingMediaSource } from "../../src/models/RecordingMediaSource.js";

export const multiRecordingIndex: SteamRecordingIndex = {
    timelines: [
        {
            timelineId: "timeline_235757020261108_170547",
            gameId: "2357570",
            recordings: [
                {
                    recordingId: "bg_2357570_20261108_170710",
                    startOffsetMs: 82879,
                    durationMs: 79756,
                    recordingZeroTimelineOffsetMs: 82879
                },
                {
                    recordingId: "bg_2357570_20261108_170830",
                    startOffsetMs: 162724,
                    durationMs: 15696,
                    recordingZeroTimelineOffsetMs: 162724
                }
            ]
        }
    ]
};

export const recordingRoot = join(
    "testdata",
    "303",
    "gamerecordings"
);

export const multiRecordingTimeline: RecordingTimeline = {
    accountId: "303",
    appId: "2357570",
    date: "20261108",
    time: "170547",
    fileName: "timeline_235757020261108_170547.json",
    filePath: join(
        recordingRoot,
        "timelines",
        "timeline_235757020261108_170547.json"
    )
};

export const multiRecordingMediaSources: RecordingMediaSource[] = [
    {
    id: "bg_2357570_20261108_170710",
    appId: "2357570",
    recordingRoot,
    videoDirectory: join(
        recordingRoot,
        "video",
        "bg_2357570_20261108_170710"
    ),
    manifestPath: join(
        recordingRoot,
        "video",
        "bg_2357570_20261108_170710",
        "session.mpd"
    ),
    periodCount: 1,
    periodStartMs: 0,
    declaredDurationMs: 79756,
    video: null,
    audio: null
},
{
    id: "bg_2357570_20261108_170830",
    appId: "2357570",
    recordingRoot,
    videoDirectory: join(
        recordingRoot,
        "video",
        "bg_2357570_20261108_170830"
    ),
    manifestPath: join(
        recordingRoot,
        "video",
        "bg_2357570_20261108_170830",
        "session.mpd"
    ),
    periodCount: 1,
    periodStartMs: 0,
    declaredDurationMs: 15696,
    video: null,
    audio: null
}];