import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTrackAvailability, buildSegmentRanges } from "../src/services/RecordingAvailabilityService.js";
import { continuousVideoTrack, emptyVideoTrack, partialVideoTrack, gappedVideoTrack, shiftedVideoTrack, inconsistentVideoTrack, continuousAudioTrack, singleSegmentVideoTrack, shiftedPartialVideoTrack } from "./fixtures/recordingAvailability.fixture.js"

test("returns empty availability when track is null", () => {


    const trackType = "video";
    const track = null;


    const result = analyzeTrackAvailability(trackType, track);

    // Assert
    assert.deepEqual(result, {
        track: "video",
        firstSegment: null,
        lastSegment: null,
        availableSegments: 0,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: null,
        segmentRanges: []
    });

});

test("returns empty availability when track has no segments", () => {


    const track = emptyVideoTrack

    const result = analyzeTrackAvailability("video", track);

    assert.deepEqual(result, {
        track: "video",
        firstSegment: null,
        lastSegment: null,
        availableSegments: 0,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: null,
        segmentRanges: []
    });

});

test("returns complete availability for a continuous track", () => {


    const track = continuousVideoTrack;


    const result = analyzeTrackAvailability("video", track);

    // Assert
    assert.deepEqual(result, {
        track: "video",
        firstSegment: 1,
        lastSegment: 10,
        availableSegments: 10,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 0,
        segmentRanges: [
            { firstSegment: 1, lastSegment: 10 }
        ]
    });

});

test("returns partial availability when initial segments are missing", () => {

    const track = partialVideoTrack;

    const result = analyzeTrackAvailability("video", track);

    // Assert
    assert.deepEqual(result, {
        track: "video",
        firstSegment: 5,
        lastSegment: 10,
        availableSegments: 6,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 4,
        segmentRanges: [{ firstSegment: 5, lastSegment: 10 }]
    });

});

test("returns availability with missing internal segments", () => {

    const track = gappedVideoTrack;
    const result = analyzeTrackAvailability("video", track);

    // Assert
    assert.deepEqual(result, {
        track: "video",
        firstSegment: 5,
        lastSegment: 12,
        availableSegments: 6,
        missingInternalSegments: 2,
        missingBeforeFirstFromManifest: 4,
        segmentRanges: [
            { firstSegment: 5, lastSegment: 7 },
            { firstSegment: 10, lastSegment: 12 }
        ]
    });

});

test("returns correct availability when manifest start number is shifted", () => {

    const track = shiftedVideoTrack;
    const result = analyzeTrackAvailability("video", track);

    assert.deepEqual(result, {
        track: "video",
        firstSegment: 1171,
        lastSegment: 1180,
        availableSegments: 10,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 0,
        segmentRanges: [{ firstSegment: 1171, lastSegment: 1180 }]
    });

});

test("does not return negative missing segments when first segment precedes manifest start", () => {

    const track = inconsistentVideoTrack;
    const result = analyzeTrackAvailability("video", track);

    assert.deepEqual(result, {
        track: "video",
        firstSegment: 5,
        lastSegment: 15,
        availableSegments: 11,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: null,
        segmentRanges: [{ firstSegment: 5, lastSegment: 15 }]
    });

});

test("returns complete availability for a continuous audio track", () => {

    const track = continuousAudioTrack;
    const result = analyzeTrackAvailability("audio", track);

    assert.deepEqual(result, {
        track: "audio",
        firstSegment: 1,
        lastSegment: 10,
        availableSegments: 10,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 0,
        segmentRanges: [{ firstSegment: 1, lastSegment: 10 }]
    });

});

test("returns correct availability for a single segment track", () => {

    const track = singleSegmentVideoTrack;
    const result = analyzeTrackAvailability("video", track);

    assert.deepEqual(result, {
        track: "video",
        firstSegment: 1,
        lastSegment: 1,
        availableSegments: 1,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 0,
        segmentRanges: [{ firstSegment: 1, lastSegment: 1 }]
    });

});

test("returns partial availability when shifted manifest has missing initial segments", () => {

    const track = shiftedPartialVideoTrack;
    const result = analyzeTrackAvailability("video", track);

    assert.deepEqual(result, {
        track: "video",
        firstSegment: 1175,
        lastSegment: 1180,
        availableSegments: 6,
        missingInternalSegments: 0,
        missingBeforeFirstFromManifest: 4,
        segmentRanges: [{ firstSegment: 1175, lastSegment: 1180 }]
    });

});

test("returns no ranges when segment list is empty", () => {

    const segmentNumbers: number[] = [];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, []);
});

test("returns a single range for one segment", () => {

    const segmentNumbers = [1];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 1 }
    ]);
});

test("returns a single range for consecutive segments", () => {

    const segmentNumbers = [1, 2, 3, 4];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 4 }
    ]);
});

test("returns correct range when initial segments are missing", () => {

    const segmentNumbers = [50, 51, 52];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 50, lastSegment: 52 }
    ]);
});

test("splits ranges when an internal segment is missing", () => {

    const segmentNumbers = [1, 2, 4, 5];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 2 },
        { firstSegment: 4, lastSegment: 5 }
    ]);
});

test("returns multiple ranges when several gaps exist", () => {

    const segmentNumbers = [1, 2, 3, 5, 6, 8, 9, 11];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 3 },
        { firstSegment: 5, lastSegment: 6 },
        { firstSegment: 8, lastSegment: 9 },
        { firstSegment: 11, lastSegment: 11 }
    ]);
});

test("returns individual ranges for isolated segments", () => {

    const segmentNumbers = [2, 5, 8];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 2, lastSegment: 2 },
        { firstSegment: 5, lastSegment: 5 },
        { firstSegment: 8, lastSegment: 8 }
    ]);
});

test("handles a gap immediately after the first segment", () => {

    const segmentNumbers = [1, 3, 4, 5];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 1 },
        { firstSegment: 3, lastSegment: 5 }
    ]);
});

test("handles an isolated segment at the end of the list", () => {

    const segmentNumbers = [1, 2, 3, 5];

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(result, [
        { firstSegment: 1, lastSegment: 3 },
        { firstSegment: 5, lastSegment: 5 }
    ]);
});

test("does not modify the original segment numbers", () => {

    const segmentNumbers = Object.freeze([5, 6, 9, 10]);

    const result = buildSegmentRanges(segmentNumbers);

    assert.deepEqual(segmentNumbers, [5, 6, 9, 10]);

    assert.deepEqual(result, [
        { firstSegment: 5, lastSegment: 6 },
        { firstSegment: 9, lastSegment: 10 }
    ]);
});