import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { createDashRecording } from "./fixtures/dash.fixture.js";
import { createManifest } from "./fixtures/manifest.fixture.js";
import { exportClip } from "../src/services/RecordingExportService.js";
import { probeMp4 } from "../src/services/FFprobeService.js";
import { withTemporaryManifest } from "../src/services/ManifestAdapterService.js";
import { readMpdDocument } from "../src/utils/readMpdDocument.js";

const execFileAsync = promisify(execFile);

test("limits both Steam tracks without resetting a shifted start number or changing the original", async t => {
    const xml = `<MPD mediaPresentationDuration="PT1H2M25.994S"><Period start="PT11M">
        <AdaptationSet>
            <Representation id="0">
                <SegmentTemplate timescale="1000000" duration="3000000" startNumber="221"
                    media="chunk-stream$RepresentationID$-$Number%05d$.m4s"/>
            </Representation>
        </AdaptationSet>
        <AdaptationSet>
            <SegmentTemplate timescale="1000" duration="3000" startNumber="221" media="audio-$Number$.m4s"/>
        </AdaptationSet>
    </Period></MPD>`;
    const path = await createManifest(t, xml);
    await withTemporaryManifest(path, async temp => {
        const { period } = await readMpdDocument(temp);
        assert.equal(period["@_start"], "PT11M");
        assert.deepEqual(period.AdaptationSet, [
            { Representation: { "@_id": "0", SegmentTemplate: {
                "@_timescale": "1000000", "@_startNumber": "221",
                "@_media": "chunk-stream$RepresentationID$-$Number%05d$.m4s",
                SegmentTimeline: { S: { "@_d": "3000000", "@_r": "1" } }
            } } },
            { SegmentTemplate: {
                "@_timescale": "1000", "@_startNumber": "221", "@_media": "audio-$Number$.m4s",
                SegmentTimeline: { S: { "@_d": "3000", "@_r": "1" } }
            } }
        ]);
    }, 6000);
    assert.equal(await readFile(path, "utf8"), xml);
    assert.deepEqual(await readdir(dirname(path)), ["session.mpd"]);
});

test("the CLI exports the first second, keeps both codecs and produces a decodable MP4", async t => {
    const path = await createDashRecording(t);
    const directory = dirname(path);
    const before = await readFile(path);
    const files = await readdir(directory);
    const output = join(directory, "Mi primera jugada.mp4");
    await execFileAsync(process.execPath, ["--import", "tsx", "src/export.ts", path, output, "1"]);
    const result = await probeMp4(output);
    assert.deepEqual(result.streams.map(s => s.codec_name), ["h264", "aac"]);
    assert.ok(result.streams.every(s => Number(s.nb_read_packets) > 0));
    assert.ok(Math.abs(Number(result.format.duration) - 1) < 0.1);
    await execFileAsync("ffmpeg", [
        "-nostdin", "-v", "error", "-xerror", "-i", output,
        "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"
    ], { timeout: 30_000 });
    assert.deepEqual(await readFile(path), before);
    assert.deepEqual((await readdir(directory)).sort(), [...files, "Mi primera jugada.mp4"].sort());
});

test("preserves an existing destination and cleans up the staging directory", async t => {
    const path = await createDashRecording(t);
    const directory = dirname(path);
    const output = join(directory, "existing.mp4");
    await writeFile(output, "keep this");
    const files = await readdir(directory);
    await assert.rejects(exportClip(path, output, 1000), { code: "EEXIST" });
    assert.equal(await readFile(output, "utf8"), "keep this");
    assert.deepEqual((await readdir(directory)).sort(), files.sort());
});

test("rejects a truncated clip and leaves no output or temporary files", async t => {
    const path = await createDashRecording(t);
    const directory = dirname(path);
    const files = await readdir(directory);
    await assert.rejects(exportClip(path, join(directory, "short.mp4"), 6000), /duration/i);
    assert.deepEqual((await readdir(directory)).sort(), files.sort());
});

test("cleans up after a missing video fragment", async t => {
    const path = await createDashRecording(t);
    const directory = dirname(path);
    await unlink(join(directory, "chunk-stream0-00001.m4s"));
    const files = await readdir(directory);
    await assert.rejects(exportClip(path, join(directory, "missing.mp4"), 2000));
    assert.deepEqual((await readdir(directory)).sort(), files.sort());
});

test("rejects non-MP4 destinations and invalid durations before creating files", async t => {
    const path = await createManifest(t, "<MPD/>");
    await assert.rejects(exportClip(path, path, 1000), /\.mp4/);
    await assert.rejects(exportClip(path, path + ".mp4", 0), RangeError);
    assert.deepEqual(await readdir(dirname(path)), ["session.mpd"]);
});

test("reports EEXIST before trying to open a missing input", async t => {
    const path = await createManifest(t);
    const output = join(dirname(path), "reserved.mp4");
    await writeFile(output, "previous clip");
    await assert.rejects(exportClip(path, output, 1000), { code: "EEXIST" });
    assert.equal(await readFile(output, "utf8"), "previous clip");
});

test("copies each frame once with increasing video DTS for one and two fragments", async t => {
    const path = await createDashRecording(t);
    for (const seconds of [1, 2]) {
        const output = join(dirname(path), `clip-${seconds}.mp4`);
        await exportClip(path, output, seconds * 1000);
        const { stdout } = await execFileAsync("ffprobe", [
            "-v", "error", "-select_streams", "v:0", "-show_packets",
            "-show_entries", "packet=dts", "-of", "json", output
        ], { timeout: 30_000 });
        const { packets }: { packets: { dts: number }[] } = JSON.parse(stdout);
        // The test recording is exactly 10 fps, with one keyframe per second.
        assert.equal(packets.length, 10 * seconds);
        let previous = -Infinity;
        for (const { dts } of packets) {
            assert.ok(Number.isFinite(dts) && dts > previous, `Non-increasing DTS: ${previous} -> ${dts}`);
            previous = dts;
        }
    }
});
