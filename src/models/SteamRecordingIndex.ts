
export interface SteamRecordingIndex {
    timelines: SteamIndexedTimeline[];
}

export interface SteamIndexedTimeline {
    timelineId:string;
    gameId:string;
    recordings: SteamIndexedRecording[];
}

export interface SteamIndexedRecording{
    recordingId:string;
    startOffsetMs:number;
    durationMs:number;
    recordingZeroTimelineOffsetMs:number;
}
