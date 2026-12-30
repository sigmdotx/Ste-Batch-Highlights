import test from "node:test";
import assert from "node:assert/strict";
import { buildFFmpegArgs } from "../src/services/FFmpegService.js";

test("maps local DASH video and audio to MP4 without re-encoding or overwriting", () => {
    const source = "C:\\Steam Library\\session.mpd";
    const output = "E:\\Mis clips\\first clip.mp4";
    assert.deepEqual(buildFFmpegArgs(source, output, 6250), [
        "-nostdin", "-v", "error", "-xerror", "-n",
        "-protocol_whitelist", "file", "-f", "dash",
        "-analyzeduration", "250000", "-i", source,
        "-t", "6.25", "-map", "0:v:0", "-map", "0:a:0",
        "-c", "copy", "-movflags", "+faststart", "-f", "mp4", output
    ]);
});

test("rejects invalid clip lengths", () => {
    for (const ms of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => buildFFmpegArgs("in.mpd", "out.mp4", ms), RangeError);
    }
});

test("limits decoder, filters and encoder for highlights", () => {

    const args = buildFFmpegArgs("in.mpd", "out.mp4", 1000, 0);

    const input = args.indexOf("-i");
    const decoder = args.indexOf("-threads:v");
    const encoder = args.lastIndexOf("-threads:v");
    const filters = args.indexOf("-filter_threads");

    assert.ok(decoder >= 0 && decoder < input && input < encoder);
    assert.equal(args[decoder + 1], "2");
    assert.equal(args[encoder + 1], "3");
    assert.ok(filters >= 0);
    assert.equal(args[filters + 1], "1");
});
