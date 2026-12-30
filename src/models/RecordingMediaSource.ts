export interface RecordingMediaTrack {
    representationId: string;
    codec: string;
    bandwidthBps: number | null;

    width?: number;
    height?: number;

    // Segment metadata
    startNumber: number;
    segmentDurationMs: number | null;

    firstSegment: number | null;
    lastSegment: number | null;
    segmentCount: number;
    missingSegments: number;
    segmentNumbers: number[];
}

export interface RecordingMediaSource {
    id: string;
    appId: string;

    recordingRoot: string;
    videoDirectory: string;
    manifestPath: string;

    periodCount: number;
    periodStartMs: number;
    declaredDurationMs: number | null;

    video: RecordingMediaTrack | null;
    audio: RecordingMediaTrack | null;

}
