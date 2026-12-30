import type { RecordingMediaTrack } from "../../src/models/RecordingMediaSource.js";

export const continuousVideoTrack: RecordingMediaTrack = {
    representationId: "0",
    codec: "avc1.640028",
    bandwidthBps: 5000000,
    width: 1920,
    height: 1080,
    startNumber: 1,
    segmentDurationMs: 2000,
    firstSegment: 1,
    lastSegment: 10,
    segmentCount: 10,
    missingSegments: 0,
    segmentNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
};

export const emptyVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    firstSegment: null,
    lastSegment: null,
    segmentCount: 0,
    missingSegments: 0,
    segmentNumbers: []
};

export const partialVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    firstSegment: 5,
    lastSegment: 10,
    segmentCount: 6,
    missingSegments: 0,
    segmentNumbers: [5, 6, 7, 8, 9, 10]

};

export const gappedVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    firstSegment: 5,
    lastSegment: 12,
    segmentCount: 6,
    missingSegments: 2,
    segmentNumbers: [5, 6, 7, 10, 11, 12]
};

export const shiftedVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    startNumber: 1171,
    firstSegment: 1171,
    lastSegment: 1180,
    segmentNumbers: [1171, 1172, 1173, 1174, 1175, 1176, 1177, 1178, 1179, 1180]
};

export const inconsistentVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    startNumber: 10,
    firstSegment: 5,
    lastSegment: 15,
    segmentCount: 11,
    missingSegments: 0,
    segmentNumbers: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
};

export const continuousAudioTrack: RecordingMediaTrack = {
    representationId: "1",
    codec: "mp4a.40.2",
    bandwidthBps: 128000,
    startNumber: 1,
    segmentDurationMs: 2000,
    firstSegment: 1,
    lastSegment: 10,
    segmentCount: 10,
    missingSegments: 0,
    segmentNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
};

export const singleSegmentVideoTrack: RecordingMediaTrack = {
    ...continuousVideoTrack,
    firstSegment: 1,
    lastSegment: 1,
    segmentCount: 1,
    segmentNumbers: [1]
};

export const shiftedPartialVideoTrack: RecordingMediaTrack = {
    ...shiftedVideoTrack,
    firstSegment: 1175,
    lastSegment: 1180,
    segmentCount: 6,
    missingSegments: 0,
    segmentNumbers: [1175, 1176, 1177, 1178, 1179, 1180]
};