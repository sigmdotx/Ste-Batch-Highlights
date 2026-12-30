import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import protobuf from "protobufjs";
import { report } from "../src/services/RuntimeLog.js";
import { discoverRecordingPaths } from "../src/services/SteamPathResolver.js";
import { discoverGameTimelines } from "../src/services/GameRecordingDiscovery.js";
import { readRecordingIndex } from "../src/services/RecordingIndexService.js";

test("diagnostics keep known system codes and discard messages, paths, URLs and raw errors", t => {
    const calls: unknown[][] = [];
    t.mock.method(console, "error", (...args: unknown[]) => calls.push(args));
    const secret = "C:\\Users\\PrivatePlayer\\userdata\\123456789\\file.mp4\nhttp://localhost/?token=secret";
    for (const code of ["EACCES", secret, "123456789"]) {
        report("error", "operation", Object.assign(Error(secret), { code, stderr: secret }));
    }
    assert.equal(calls.length, 3);
    assert.match(String(calls[0]), /EACCES/);
    assert.doesNotMatch(JSON.stringify(calls), /PrivatePlayer|123456789|secret|localhost|file\.mp4/);
});

test("normal Steam discovery is silent and malformed indexes produce anonymous warnings", async t => {
    const dir = await mkdtemp(join(tmpdir(), "PrivatePlayer "));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const root = join(dir, "userdata", "123456789", "gamerecordings");
    await mkdir(join(dir, "userdata", "0"), { recursive: true });
    await mkdir(join(root, "timelines"), { recursive: true });
    await writeFile(join(root, "timelines", "private-recording.zip"), "");
    const calls: unknown[][] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
        t.mock.method(console, level, (...args: unknown[]) => calls.push(args));
    }
    const roots = await discoverRecordingPaths(dir);
    assert.deepEqual(roots, [root]);
    assert.deepEqual(await discoverGameTimelines(roots), []);
    assert.equal(calls.length, 0);
    const schema = await protobuf.load(join("src", "proto", "gamerecording.proto"));
    const type = schema.lookupType("CGameRecordingFile");
    const msg = type.fromObject({ timelines: [{ timelineId: "PrivatePlayer" }] });
    await writeFile(join(root, "gamerecording.pb"), type.encode(msg).finish());
    await readRecordingIndex(root);
    assert.equal(calls.length, 1);
    assert.doesNotMatch(JSON.stringify(calls), /PrivatePlayer|123456789|userdata|gamerecording/);
});

test("CLI errors do not print input paths or child command lines", () => {
    const path = join(tmpdir(), "PrivatePlayer", "123456789", "missing.mpd");
    for (const [command, ...args] of [["probe", path], ["batch", "--timeline", path], ["events", "--steam", path]]) {
        const run = spawnSync(process.execPath, ["--import", "tsx", "src/" + command + ".ts", ...args], { encoding: "utf8" });
        assert.equal(run.status, 1);
        assert.match(run.stderr, /Ste-Batch/);
        assert.doesNotMatch(run.stdout + run.stderr, /PrivatePlayer|123456789|missing\.mpd|node:internal/);
    }
});
