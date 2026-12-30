import test from "node:test";
import assert from "node:assert/strict";

import { buildMediaRanges } from "../src/services/RecordingAvailabilityService.js";

const directory = "Steam Library/video/bg_test";
const single = [{ firstSegment: 1, lastSegment: 1 }];

test("returns no ranges when a track has no segments or timing", () => {
    assert.deepEqual(buildMediaRanges([], 1, null, 0, directory), []);
});

test("uses an exclusive end even for a single segment", () => {
    assert.deepEqual(buildMediaRanges(single, 1, 2500, 0, directory), [
        { firstSegment: 1, lastSegment: 1, startMs: 0, endMs: 2500, sourceDirectory: directory }
    ]);
});

test("applies the shifted Steam period once and returns the nominal end", () => {
    const segments = [{ firstSegment: 550, lastSegment: 1699 }];
    assert.deepEqual(buildMediaRanges(segments, 550, 3000, 1_647_000, directory), [
        {
            firstSegment: 550,
            lastSegment: 1699,
            startMs: 1_647_000,
            endMs: 5_097_000,
            sourceDirectory: directory
        }
    ]);
});

test("preserves leading and internal gaps without mutating the source ranges", () => {
    const segments = Object.freeze([
        Object.freeze({ firstSegment: 5, lastSegment: 6 }),
        Object.freeze({ firstSegment: 9, lastSegment: 9 })
    ]);
    const ranges = buildMediaRanges(segments, 3, 1500, 500, directory);
    assert.deepEqual(ranges.map(r => [r.startMs, r.endMs]), [[3500, 6500], [9500, 11000]]);
});

test("rejects invalid duration, numbering and period offsets", () => {
    for (const duration of [null, 0, -1, NaN, Infinity]) {
        assert.throws(() => buildMediaRanges(single, 1, duration, 0, directory), /segmentDurationMs/);
    }
    for (const start of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => buildMediaRanges(single, start, 1, 0, directory), /start number/);
    }
    for (const period of [-1, NaN, Infinity]) {
        assert.throws(() => buildMediaRanges(single, 1, 1, period, directory), /period start/);
    }
});

test("rejects reversed, fractional, unsafe and pre-manifest segment numbers", () => {
    for (const [firstSegment, lastSegment] of [[4, 3], [2.5, 3], [2, 2 ** 53], [1, 3]] as const) {
        const ranges = [{ firstSegment, lastSegment }];
        assert.throws(() => buildMediaRanges(ranges, 2, 3000, 0, directory), /Invalid/);
    }
});
