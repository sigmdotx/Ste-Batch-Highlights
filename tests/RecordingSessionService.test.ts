import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import type { RecordingMediaSource } from "../src/models/RecordingMediaSource.js";
import { findMatchingMediaSources } from "../src/services/RecordingSessionService.js";
import { multiRecordingIndex, multiRecordingMediaSources, multiRecordingTimeline } from "./fixtures/recordingSession.fixture.js";


test("matches multiple recordings from the same timeline", () => {

    const matches = findMatchingMediaSources(
        multiRecordingTimeline,
        multiRecordingIndex,
        multiRecordingMediaSources
    );

    assert.equal(matches.length, 2);
    assert.deepEqual(
        matches.map(match => ({
            recordingId: match.mediaSource.id,
            startOffsetMs: match.indexedRecording.startOffsetMs,
            durationMs: match.indexedRecording.durationMs,
            recordingZeroTimelineOffsetMs:
                match.indexedRecording.recordingZeroTimelineOffsetMs
        })),
        [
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
    );
});

test("returns only available media sources", () => {

    const availableSources = multiRecordingMediaSources.filter(
        source => source.id !== "bg_2357570_20261108_170830"
    );

    const matches = findMatchingMediaSources(
        multiRecordingTimeline,
        multiRecordingIndex,
        availableSources
    );

    assert.equal(matches.length, 1);
    assert.equal(
        matches[0]?.mediaSource.id,
        "bg_2357570_20261108_170710"
    );
});

test("does not match recordings from another Steam account", () => {

    const source = multiRecordingMediaSources[0];
    assert.ok(source);

    const otherAccountRoot = join(
        "testdata",
        "202",
        "gamerecordings"
    );

    const foreignSource: RecordingMediaSource = {
        ...source,
        recordingRoot: otherAccountRoot,
        videoDirectory: join(
            otherAccountRoot,
            "video",
            source.id
        ),
        manifestPath: join(
            otherAccountRoot,
            "video",
            source.id,
            "session.mpd"
        )
    };

    const matches = findMatchingMediaSources(multiRecordingTimeline, multiRecordingIndex, [foreignSource]);
    assert.deepEqual(matches, []);

});

test("matches only recordings from the correct account in a mixed catalog", () => {


    // Arrange a catalog with multiple accounts.
    const source = multiRecordingMediaSources[0];
    assert.ok(source);
    const otherAccountRoot = join(
        "testdata",
        "202",
        "gamerecordings"
    );
    const foreignSource: RecordingMediaSource = {
        ...source,
        recordingRoot: otherAccountRoot,
        videoDirectory: join(
            otherAccountRoot,
            "video",
            source.id
        ),
        manifestPath: join(
            otherAccountRoot,
            "video",
            source.id,
            "session.mpd"
        )
    };
    const mixedSources: RecordingMediaSource[] = [
        foreignSource,
        ...multiRecordingMediaSources
    ];

    // Run the function.
    const matches = findMatchingMediaSources(multiRecordingTimeline, multiRecordingIndex, mixedSources);

    // Check the results.
    assert.equal(matches.length, 2);
    assert.deepEqual(
        matches.map(match => match.mediaSource),
        multiRecordingMediaSources
    );
});

test("returns no recordings when index is null", () => {
    const result = findMatchingMediaSources(
        multiRecordingTimeline,
        null,
        []
    );

    assert.deepEqual(result, []);
});