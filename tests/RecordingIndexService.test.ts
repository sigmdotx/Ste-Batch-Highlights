import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import protobuf from "protobufjs";
import { readRecordingIndex } from "../src/services/RecordingIndexService.js";

const valid = {
    recordingId: "bg_730_20261226_205833",
    startOffsetMs: 0, durationMs: 9000, recordingZeroTimelineOffsetMs: 0
};

async function fixture(t: TestContext, timelines?: object[]) {
    const root = await mkdtemp(join(tmpdir(), "Steam index "));
    t.after(() => rm(root, { recursive: true, force: true }));
    if (timelines) {
        const proto = await protobuf.load(join("src", "proto", "gamerecording.proto"));
        const type = proto.lookupType("CGameRecordingFile");
        const message = type.fromObject({ timelines });
        await writeFile(join(root, "gamerecording.pb"), type.encode(message).finish());
    }
    return root;
}

test("keeps valid recordings in the same timeline and another game when durationMs is absent", async t => {
    const other = { ...valid, recordingId: "bg_1422450_20261226_023828" };
    const root = await fixture(t, [
        { timelineId: "cs2", gameId: 730, recordings: [
            { recordingId: "incomplete", startOffsetMs: 1, recordingZeroTimelineOffsetMs: 1 }, valid
        ] },
        { timelineId: "deadlock", gameId: 1422450, recordings: [other] }
    ]);
    const warnings: string[] = [];
    const index = await readRecordingIndex(root, message => warnings.push(message));
    assert.deepEqual(index?.timelines.map(timeline => timeline.recordings), [[valid], [other]]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /cs2.*incomplete.*durationMs.*missing/);
});

test("skips unsafe values and missing offsets without inventing zero offsets", async t => {
    const root = await fixture(t, [{ timelineId: "cs2", gameId: 730, recordings: [
        { ...valid, durationMs: "18446744073709551615" },
        { ...valid, startOffsetMs: undefined },
        { ...valid, recordingZeroTimelineOffsetMs: undefined },
        { ...valid, recordingId: "" },
        valid
    ] }]);
    const warnings: string[] = [];
    const index = await readRecordingIndex(root, message => warnings.push(message));
    assert.deepEqual(index?.timelines[0]?.recordings, [valid]);
    assert.equal(warnings.length, 4);
    assert.match(warnings[0]!, /durationMs.*18446744073709551615/);
    assert.match(warnings[1]!, /startOffsetMs/);
    assert.match(warnings[2]!, /recordingZeroTimelineOffsetMs/);
    assert.match(warnings[3]!, /recordingId/);
});

test("isolates malformed timelines and retains timelines without usable recordings", async t => {
    const root = await fixture(t, [
        { gameId: 730 }, { timelineId: "missingGame" },
        { timelineId: "empty", gameId: 730, recordings: [{ recordingId: "incomplete" }] }
    ]);
    const warnings: string[] = [];
    const index = await readRecordingIndex(root, message => warnings.push(message));
    assert.deepEqual(index?.timelines, [{ timelineId: "empty", gameId: "730", recordings: [] }]);
    assert.equal(warnings.length, 3);
});

test("distinguishes a missing index from a truncated or unreadable file", async t => {
    const root = await fixture(t);
    assert.equal(await readRecordingIndex(root), null);
    const file = join(root, "gamerecording.pb");
    await writeFile(file, Buffer.alloc(0));
    await assert.rejects(readRecordingIndex(root), /empty/i);
    await writeFile(file, Buffer.from([0x0a, 0x05, 0x12]));
    await assert.rejects(readRecordingIndex(root));
});
