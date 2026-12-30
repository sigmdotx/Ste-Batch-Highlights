import type { RecordingMediaSource } from "./RecordingMediaSource.js";
import type { SteamIndexedRecording } from "./SteamRecordingIndex.js";

export interface MatchedRecording {
    indexedRecording: SteamIndexedRecording;
    mediaSource: RecordingMediaSource;
}