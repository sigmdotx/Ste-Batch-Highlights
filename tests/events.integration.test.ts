import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import protobuf from "protobufjs";

const execFileAsync = promisify(execFile);

async function fixture(t: TestContext) {
    const steam = await mkdtemp(join(tmpdir(), "Steam events "));
    t.after(() => rm(steam, { recursive: true, force: true }));
    for (const account of ["0", "101", "202"]) {
        const dir = join(steam, "userdata", account, "gamerecordings", "timelines");
        await mkdir(dir, { recursive: true });
        const timeline = { daterecorded: "1", starttime: "0", endtime: "10000" };
        const icon = account === "101" ? "cs2_gun_kill" : "cs2_death";
        const entries = [{ type: "event", time: "123", id: "1", icon }];
        await writeFile(join(dir, "timeline_73020260101_010203.json"), JSON.stringify({ ...timeline, entries }));
        await writeFile(join(dir, "timeline_235757020260101_010203.json"), JSON.stringify(timeline));
    }
    return steam;
}

async function run(steam: string, ...args: string[]) {
    const { stdout } = await execFileAsync(process.execPath, [
        "--import", "tsx", "src/events.ts", "--steam", steam, "--include-account-id", ...args
    ], { timeout: 30000 });
    return stdout.split(/\r?\n/).filter(line => line.startsWith("{")).map(line => JSON.parse(line));
}

test("events CLI separates accounts with identical file names and skips account zero", async t => {
    const rows = await run(await fixture(t), "--app", "730");
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.find(row => row.accountId === "101").counts, { kill: 1 });
    assert.deepEqual(rows.find(row => row.accountId === "202").counts, { death: 1 });
});

test("events CLI filters by account and app and reports empty timelines", async t => {
    const rows = await run(await fixture(t), "--account", "202", "--app", "2357570");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].accountId, "202");
    assert.equal(rows[0].entries, 0);
    assert.deepEqual(rows[0].counts, {});
});

test("events CLI never falls back to another account when a selection has no data", async t => {

    await assert.rejects(
        run(await fixture(t), "--account", "303"),
        {
            code: 1,
            stderr: /No readable timelines were found|No se encontraron timelines/,
            stdout: /^(?![\s\S]*"accountId")/
        }
    );

});

async function fixtureWithGap(t: TestContext) {
    const steam = await fixture(t);
    const root = join(steam, "userdata", "101", "gamerecordings");
    const timelineId = "timeline_73020260101_010203";
    const recordingId = "bg_730_20260101_010203";
    const dir = join(root, "video", recordingId);
    await mkdir(dir, { recursive: true });

    const proto = await protobuf.load(join("src", "proto", "gamerecording.proto"));
    const type = proto.lookupType("CGameRecordingFile");
    const recording = { recordingId, startOffsetMs: 100, durationMs: 3000, recordingZeroTimelineOffsetMs: 100 };
    const index = type.create({ timelines: [{ timelineId, gameId: 730, recordings: [recording] }] });
    await writeFile(join(root, "gamerecording.pb"), type.encode(index).finish());
    const entries = ["123", "2123"].map((time, i) => ({
        id: String(i + 1), type: "event", icon: "cs2_gun_kill", time
    }));
    await writeFile(join(root, "timelines", timelineId + ".json"), JSON.stringify({
        daterecorded: "1", starttime: "0", endtime: "3100", entries
    }));
    await writeFile(join(dir, "session.mpd"), `<MPD mediaPresentationDuration="PT3S"><Period>
        <AdaptationSet contentType="video"><Representation id="0">
            <SegmentTemplate duration="1"/></Representation></AdaptationSet>
        <AdaptationSet contentType="audio"><Representation id="1">
            <SegmentTemplate duration="1"/></Representation></AdaptationSet>
    </Period></MPD>`);
    for (const id of [0, 1]) {
        for (const n of [1, 3]) await writeFile(join(dir, `chunk-stream${id}-0000${n}.m4s`), "");
    }
    return steam;
}

test("events --sync uses each account's index and checks gaps inside kill sequences", async t => {

    const steam = await fixtureWithGap(t);
    const rows = await run(steam, "--app", "730", "--sync", "--list");
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.find(row => row.accountId === "101").sync, {
        events: { matched: 2 }, sequences: { no_continuous_av: 2 }
    });
    assert.deepEqual(rows.find(row => row.accountId === "202").sync.events, { missing_index: 1 });
    const original = await run(steam, "--app", "730", "--account", "101");
    assert.equal("sync" in original[0], false);
});

test("events --sync reports a damaged index separately and still processes other accounts", async t => {

    const steam = await fixture(t);

    const root = join(
        steam,
        "userdata",
        "101",
        "gamerecordings"
    );

    await writeFile(
        join(root, "gamerecording.pb"),
        Buffer.from([0x0a, 0x05, 0x12])
    );

    await assert.rejects(
        run(steam, "--app", "730", "--sync"),
        error => {

            const failure = error as {
                code?: number;
                stdout: string;
                stderr: string;
            };

            assert.equal(failure.code, 1);

            assert.match(
                failure.stderr,
                /Could not read Steam index/
            );

            const rows = failure.stdout
                .split(/\r?\n/)
                .filter(line => line.startsWith("{"))
                .map(line => JSON.parse(line));

            assert.deepEqual(
                rows.find(row => row.accountId === "101").sync.events,
                { unreadable_index: 1 }
            );

            assert.deepEqual(
                rows.find(row => row.accountId === "202").sync.events,
                { missing_index: 1 }
            );

            return true;
        }
    );

});

test("events --windows keeps each kill inside its continuous range", async t => {

    const steam = await fixtureWithGap(t);

    const [row] = await run(
        steam,
        "--app",
        "730",
        "--account",
        "101",
        "--windows"
    );

    assert.equal(row.windows.length, 2);

    assert.equal(row.windows[0].startMs, 0);
    assert.equal(row.windows[0].endMs, 1000);

    assert.equal(row.windows[1].startMs, 2000);
    assert.equal(row.windows[1].endMs, 3000);

    assert.deepEqual(
        row.sync.sequences,
        {
            no_continuous_av: 2
        }
    );

    const [custom] = await run(
        steam,
        "--app",
        "730",
        "--account",
        "101",
        "--before-ms",
        "10",
        "--after-ms",
        "50"
    );

    assert.equal(custom.windows[0].startMs, 13);
    assert.equal(custom.windows[0].endMs, 73);
});

test("events rejects fractional margins", async t => {

    await assert.rejects(
        run(
            await fixture(t),
            "--before-ms",
            "1.5"
        ),
        {
            code: 1,
            stderr: /--before-ms expects/
        }
    );
});
test("events defaults to distinct per-run profiles without Steam IDs or local paths", async t => {
    const steam = await fixture(t);
    const { stdout, stderr } = await execFileAsync(process.execPath, [
        "--import", "tsx", "src/events.ts", "--steam", steam, "--app", "730", "--list"
    ]);
    const rows = stdout.split(/\r?\n/).filter(line => line.startsWith("{")).map(line => JSON.parse(line));
    assert.equal(rows.length, 2);
    assert.equal(new Set(rows.map(row => row.profile)).size, 2);
    assert.doesNotMatch(stdout + stderr, /accountId|Steam events|userdata|timeline_730|\b101\b|\b202\b/);
});
