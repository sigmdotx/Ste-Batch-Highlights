import assert from "node:assert/strict";
import test from "node:test";
import type { RecordingMediaSource } from "../src/models/RecordingMediaSource.js";
import type { TimelineEvent } from "../src/services/TimelineEventService.js";
import type { KillSequence } from "../src/services/KillSequenceService.js";
import { createEventSynchronizer } from "../src/services/EventSynchronizationService.js";
import { continuousVideoTrack } from "./fixtures/recordingAvailability.fixture.js";
import {
    multiRecordingIndex, multiRecordingMediaSources, multiRecordingTimeline as timeline, recordingRoot
} from "./fixtures/recordingSession.fixture.js";

const indexes = new Map([[recordingRoot, multiRecordingIndex]]);
const first = multiRecordingMediaSources[0]!;
const second = multiRecordingMediaSources[1]!;
const video = continuousVideoTrack;
const audio = { ...video, representationId: "1", codec: "aac", segmentDurationMs: 1000 };
const origin = 82_879;

function event(timeMs: number | null): TimelineEvent {
    return { timeline, kind: "kill", timeMs, entry: { type: "event", id: "1", time: String(timeMs) } };
}

function sequence(startTimeMs: number, endTimeMs: number): KillSequence {
    return { timeline, startTimeMs, endTimeMs, count: 2, eventIds: ["1", "2"] };
}

function makeSync(changes: Partial<RecordingMediaSource> = {}) {
    return createEventSynchronizer(timeline, indexes, [{ ...first, video, audio, ...changes }]);
}

test("maps the first instant and independent audio and video segment boundaries", () => {
    const sync = makeSync();
    const start = sync(event(origin));
    assert.ok(start.ok);
    assert.equal(start.mediaStartMs, 0);
    assert.equal(start.availableStartMs, 0);
    assert.equal(start.availableEndMs, 10_000);
    const result = sync(sequence(origin + 1999, origin + 4000));
    assert.ok(result.ok);
    assert.deepEqual(result.video, { firstSegment: 1, lastSegment: 3 });
    assert.deepEqual(result.audio, { firstSegment: 2, lastSegment: 5 });
    assert.equal(result.mediaEndMs, 4000);
    assert.deepEqual(sync(event(origin + 10_000)), { ok: false, reason: "no_continuous_av" });
});

test("uses the retained duration and applies a shifted Steam period only once", () => {
    const index = structuredClone(multiRecordingIndex);
    Object.assign(index.timelines[0]!.recordings[0]!, {
        startOffsetMs: 3_524_369, durationMs: 2_248_497, recordingZeroTimelineOffsetMs: 14_369
    });
    const track = { ...video, startNumber: 1171, segmentDurationMs: 3000,
        segmentNumbers: [1170, 1885, 1886, 1887] };
    const sync = createEventSynchronizer(timeline, new Map([[recordingRoot, index]]), [{
        ...first, periodStartMs: 3_510_000, declaredDurationMs: 2_248_497,
        video: track, audio: { ...track, representationId: "1" }
    }]);
    const result = sync(event(5_670_970));
    assert.ok(result.ok);
    assert.equal(result.mediaStartMs, 5_656_601);
    assert.equal(result.offsetInPeriodMs, 2_146_601);
    assert.equal(result.video.firstSegment, 1886);
    assert.equal(result.audio.firstSegment, 1886);
    assert.equal(result.availableStartMs, 5_652_000);
    assert.deepEqual(sync(event(3_524_368)), { ok: false, reason: "outside_recording" });
    assert.deepEqual(sync(event(3_524_369)), { ok: false, reason: "no_continuous_av" });
});

test("does not compress leading gaps or shift event time to the first surviving segment", () => {
    const sync = makeSync({ video: { ...video, segmentNumbers: [3, 4] } });
    assert.equal(sync(event(origin + 3999)).ok, false);
    const hit = sync(event(origin + 4000));
    assert.ok(hit.ok);
    assert.equal(hit.mediaStartMs, 4000);
    assert.equal(hit.availableStartMs, 4000);
    assert.equal(hit.availableEndMs, 8000);
    assert.equal(hit.video.firstSegment, 3);
});

test("rejects a sequence across an audio or video gap even if both kills are available", () => {
    for (const changes of [
        { audio: { ...audio, segmentNumbers: [1, 2, 4, 5] } },
        { video: { ...video, segmentNumbers: [1, 3] } }
    ]) {
        const sync = makeSync(changes);
        assert.ok(sync(event(origin)).ok);
        assert.ok(sync(event(origin + 4000)).ok);
        assert.deepEqual(sync(sequence(origin, origin + 4000)), { ok: false, reason: "no_continuous_av" });
    }
});

test("respects the exclusive end of both a shortened MPD and the index", () => {
    const sync = makeSync({ declaredDurationMs: 1234 });
    const hit = sync(event(origin + 1233));
    assert.ok(hit.ok);
    assert.equal(hit.availableEndMs, 1234);
    assert.deepEqual(sync(sequence(origin, origin + 1234)), { ok: false, reason: "outside_recording" });
    const track = { ...video, segmentDurationMs: 10_000 };
    const indexed = makeSync({ declaredDurationMs: null, video: track, audio: track });
    assert.ok(indexed(event(origin + 79_755)).ok);
    assert.deepEqual(indexed(event(origin + 79_756)), { ok: false, reason: "outside_recording" });
});

test("uses the second matching recording and never joins two recordings for one sequence", () => {
    const track = { ...video, segmentDurationMs: 10_000 };
    const sync = createEventSynchronizer(timeline, indexes, [first, second].map(source =>
        ({ ...source, video: track, audio: track })));
    const hit = sync(event(162_724));
    assert.ok(hit.ok);
    assert.equal(hit.recordingId, second.id);
    assert.equal(hit.manifestPath, second.manifestPath);
    assert.equal(hit.mediaStartMs, 0);
    assert.deepEqual(sync(sequence(origin, 162_724)), { ok: false, reason: "outside_recording" });
});

test("keeps accounts, games, roots and timelines isolated", () => {
    const sync = makeSync();
    for (const change of [{ accountId: "101" }, { appId: "730" }, { filePath: "other.json" }]) {
        assert.deepEqual(sync({ ...event(origin), timeline: { ...timeline, ...change } }),
            { ok: false, reason: "wrong_timeline" });
    }
    for (const change of [{ recordingRoot: "other" }, { appId: "730" }]) {
        assert.deepEqual(makeSync(change)(event(origin)), { ok: false, reason: "no_recording" });
    }
    const missing = createEventSynchronizer(timeline, new Map([["other", multiRecordingIndex]]), [first]);
    assert.deepEqual(missing(event(origin)), { ok: false, reason: "missing_index" });
});

test("rejects invalid event and sequence times without treating null as zero", () => {
    const sync = makeSync();
    for (const target of [event(null), event(-1), event(1.5), event(Infinity),
        event(Number.MAX_SAFE_INTEGER + 1), sequence(origin + 1, origin)]) {
        assert.deepEqual(sync(target), { ok: false, reason: "invalid_time" });
    }
});

test("does not guess a timestamp when the index and MPD disagree", () => {
    assert.deepEqual(makeSync({ periodStartMs: 3000 })(event(origin + 4000)),
        { ok: false, reason: "timing_mismatch" });
    assert.ok(makeSync({ periodStartMs: 1 })(event(origin + 1)).ok);
});

test("requires both tracks with usable timing and segment numbers", () => {
    for (const changes of [{ audio: null }, { video: null }, { audio: { ...audio, segmentNumbers: [] } },
        { video: { ...video, segmentDurationMs: null } }, { audio: { ...audio, segmentDurationMs: 0 } }]) {
        assert.deepEqual(makeSync(changes)(event(origin)), { ok: false, reason: "no_continuous_av" });
    }
});
