import assert from "node:assert/strict";
import test from "node:test";

import {
    buildClipWindow
} from "../src/services/ClipWindowService.js";

import type {
    SynchronizationResult
} from "../src/services/EventSynchronizationService.js";

type Target = Extract<
    SynchronizationResult,
    { ok: true }
>;

function target(
    changes: Partial<Target> = {}
): Target {

    return {
        ok: true,

        recordingId: "bg_730_20261226_205858",
        manifestPath: "session.mpd",

        mediaStartMs: 181_974,
        mediaEndMs: 181_974,

        offsetInPeriodMs: 181_974,

        availableStartMs: 0,
        availableEndMs: 540_000,

        video: {
            firstSegment: 61,
            lastSegment: 61
        },

        audio: {
            firstSegment: 61,
            lastSegment: 61
        },

        ...changes
    };
}

test("places a single CS2 kill 15 seconds into its default window", () => {

    const hit = Object.freeze(target());

    assert.deepEqual(
        buildClipWindow(hit),
        {
            recordingId: hit.recordingId,
            manifestPath: hit.manifestPath,

            startMs: 166_974,
            endMs: 196_974,
            durationMs: 30_000,

            offsetInPeriodMs: 166_974,

            trimmedBefore: false,
            trimmedAfter: false
        }
    );
});

test("covers the full CS2 streak from kill 11 to kill 14", () => {

    const clip = buildClipWindow(
        target({
            mediaEndMs: 196_786
        })
    );

    assert.ok(clip);

    assert.equal(clip.startMs, 166_974);
    assert.equal(clip.endMs, 211_786);
    assert.equal(clip.durationMs, 44_812);
});

test("applies per-clip overrides without changing global settings or losing a zero", () => {

    const settings = Object.freeze({
        beforeMs: 10_000,
        afterMs: 5000
    });

    const clip = buildClipWindow(
        target(),
        settings,
        {
            beforeMs: 0
        }
    );

    assert.equal(clip?.startMs, 181_974);
    assert.equal(clip?.endMs, 186_974);

    assert.equal(
        buildClipWindow(target(), settings)?.durationMs,
        15_000
    );

    assert.equal(
        buildClipWindow(
            target(),
            {},
            { afterMs: 2000 }
        )?.durationMs,
        17_000
    );
});

test("respects a displaced period and keeps the media clock distinct from the period offset", () => {

    const clip = buildClipWindow(
        target({
            mediaStartMs: 5_656_601,
            mediaEndMs: 5_656_601,

            availableStartMs: 3_510_000,
            availableEndMs: 5_758_497,

            offsetInPeriodMs: 2_146_601
        })
    );

    assert.equal(clip?.startMs, 5_641_601);

    assert.equal(
        clip?.offsetInPeriodMs,
        2_131_601
    );
});

test("trims the lead at a gap without moving the end or resetting the period", () => {

    const clip = buildClipWindow(
        target({
            availableStartMs: 180_000
        })
    );

    assert.ok(clip);

    assert.equal(clip.startMs, 180_000);
    assert.equal(clip.offsetInPeriodMs, 180_000);
    assert.equal(clip.endMs, 196_974);

    assert.equal(clip.trimmedBefore, true);
    assert.equal(clip.trimmedAfter, false);
});

test("trims the tail to the common audio and video end", () => {

    const clip = buildClipWindow(
        target({
            availableEndMs: 185_000
        })
    );

    assert.equal(clip?.endMs, 185_000);

    assert.equal(clip?.trimmedBefore, false);
    assert.equal(clip?.trimmedAfter, true);
});

test("rounds fractional boundaries inwards and never extends a short recording", () => {

    const clip = buildClipWindow(
        target({
            availableStartMs: 181_000.1,
            availableEndMs: 182_000.9
        })
    );

    assert.equal(clip?.startMs, 181_001);
    assert.equal(clip?.endMs, 182_000);
    assert.equal(clip?.durationMs, 999);

    assert.equal(
        buildClipWindow(
            target({
                availableEndMs: 181_974.5
            })
        ),
        null
    );
});

test("keeps the last event inside the half-open window with no trailing margin", () => {

    const clip = buildClipWindow(
        target({
            mediaEndMs: 196_786
        }),
        {
            afterMs: 0
        }
    );

    assert.equal(clip?.endMs, 196_787);
    assert.equal(clip?.trimmedAfter, false);
});

test("rejects invalid margins and inconsistent timestamps", () => {

    for (const value of [
        -1,
        1.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1
    ]) {

        assert.throws(
            () => buildClipWindow(
                target(),
                { beforeMs: value }
            ),
            RangeError
        );

        assert.throws(
            () => buildClipWindow(
                target(),
                {},
                { afterMs: value }
            ),
            RangeError
        );
    }

    for (const changes of [
        { mediaEndMs: 1 },
        { availableEndMs: 181_974 },
        { availableStartMs: 181_975 },
        { offsetInPeriodMs: -1 },
        { offsetInPeriodMs: 181_975 },
        { availableStartMs: NaN },
        { availableEndMs: Infinity }
    ]) {

        assert.throws(
            () => buildClipWindow(
                target(changes)
            ),
            RangeError
        );
    }
});