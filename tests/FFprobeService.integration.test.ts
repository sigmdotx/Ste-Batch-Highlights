import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { parseFFprobeOutput, runFFprobe } from "../src/services/FFprobeService.js";
import { createDashRecording } from "./fixtures/dash.fixture.js";
import { createManifest } from "./fixtures/manifest.fixture.js";

import { basename, dirname, join } from "node:path";
import { readdir, readFile, unlink } from "node:fs/promises";
import { probeRecording } from "../src/services/RecordingProbeService.js";

const execFileAsync = promisify(execFile);

function isFFprobeFailure(error: unknown): boolean {

    return error instanceof Error &&
        "code" in error &&
        typeof error.code === "number" &&
        error.code !== 0;

}

test("rejects when the manifest file does not exist", async (t) => {

    const manifestPath = await createManifest(t);

    await assert.rejects(
        () => runFFprobe(manifestPath),
        isFFprobeFailure
    );

});

test("rejects a malformed DASH manifest", async (t) => {

    const manifestPath = await createManifest(
        t,
        "<MPD><Period>"
    );

    await assert.rejects(
        () => runFFprobe(manifestPath),
        isFFprobeFailure
    );

});

test("reads video and audio packets from a DASH recording", async (t) => {
    const manifestPath = await createDashRecording(t);
    const output = await runFFprobe(manifestPath);

    assert.equal(typeof output, "string");

    const { streams } = parseFFprobeOutput(output);
    assert.ok(Array.isArray(streams));

    for (const type of ["video", "audio"]) {

        const track = streams.find(
            stream => stream.codec_type === type
        );

        assert.ok(
            track,
            `Missing ${type} stream`
        );

        assert.ok(
            Number(track.nb_read_packets) > 0,
            `No ${type} packets`
        );

    }

});

test("probes concurrent adapted manifests and leaves the recording intact", async (t) => {
    const path = await createDashRecording(t);
    const before = await readFile(path);
    const files = await readdir(dirname(path));
    const results = await Promise.all([probeRecording(path), probeRecording(path)]);

    for (const result of results) {
        assert.equal(result.format.format_name, "dash");
        assert.match(basename(result.format.filename ?? ""), /^\.steam-highlights-.*\.mpd$/);
        for (const type of ["video", "audio"]) {
            const track = result.streams.find(stream => stream.codec_type === type);
            assert.ok(track && Number(track.nb_read_packets) > 0);
        }
    }

    assert.deepEqual(await readFile(path), before);
    assert.deepEqual((await readdir(dirname(path))).sort(), files.sort());
});

test("removes the temporary MPD when FFprobe cannot read the init segments", async (t) => {
    const path = await createDashRecording(t);
    const directory = dirname(path);
    for (const id of [0, 1]) {
        await unlink(join(directory, `init-stream${id}.m4s`));
    }
    const before = await readFile(path);
    const files = await readdir(directory);
    await assert.rejects(probeRecording(path), isFFprobeFailure);
    assert.deepEqual(await readFile(path), before);
    assert.deepEqual((await readdir(directory)).sort(), files.sort());
});

test("does not write a temporary file for an incomplete Steam manifest", async (t) => {
    const path = await createManifest(t, "<MPD><Period>");
    await assert.rejects(probeRecording(path));
    assert.deepEqual(await readdir(dirname(path)), ["session.mpd"]);
});

test("probe CLI verifies a recording and rejects an unavailable explicit path", async (t) => {
    const path = await createDashRecording(t);
    const args = ["--import", "tsx", "src/probe.ts"];
    const { stdout } = await execFileAsync(process.execPath, [...args, path]);
    assert.match(stdout, /Muestra verificada con audio y video/);

    await assert.rejects(
        execFileAsync(process.execPath, [...args, join(dirname(path), "missing.mpd")]),
        (error: unknown) => error instanceof Error && "code" in error && error.code === 1 &&
            "stderr" in error && String(error.stderr).includes("ENOENT")
    );
});
