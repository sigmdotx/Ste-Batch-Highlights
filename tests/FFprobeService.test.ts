import test from "node:test";
import assert from "node:assert/strict";

import { buildFFprobeArgs, parseFFprobeOutput } from "../src/services/FFprobeService.js";

test("builds FFprobe arguments for a DASH manifest", () => {

    const manifestPath = "C:\\Steam\\video\\session.mpd";

    const result = buildFFprobeArgs(manifestPath);

    assert.deepEqual(result, [
        "-v", "error",
        "-protocol_whitelist", "file",
        "-f", "dash",
        "-read_intervals", "%+#200",
        "-count_packets",
        "-show_streams",
        "-show_format",
        "-of", "json",
        manifestPath
    ]);

});

test("preserves manifest paths containing spaces", () => {

    const manifestPath =
        "C:\\Program Files (x86)\\Steam\\Game Recordings\\session.mpd";

    const result = buildFFprobeArgs(manifestPath);

    assert.equal(result.at(-1), manifestPath);

    assert.equal(result.length, 14);

});
const metadata = {
    streams: [
        { index: 0, codec_type: "video", codec_name: "hevc", nb_read_packets: "115" },
        { index: 1, codec_type: "audio", start_time: "-0.021333", nb_read_packets: "85" }
    ],
    format: { nb_streams: 2, format_name: "dash", duration: "57.019" }
};

test("validates packet counters and preserves negative audio timestamps", () => {
    assert.deepEqual(parseFFprobeOutput(JSON.stringify(metadata)), metadata);
});

test("distinguishes missing packet counters from zero packets", () => {
    const result = parseFFprobeOutput(JSON.stringify({
        ...metadata,
        streams: [
            { index: 0, codec_type: "video" },
            { index: 1, codec_type: "audio", nb_read_packets: "0" }
        ]
    }));
    assert.equal(result.streams[0]?.nb_read_packets, undefined);
    assert.equal(result.streams[1]?.nb_read_packets, "0");
});

test("rejects invalid packet counts without coercion", () => {
    for (const value of ["", "N/A", "1.2", "-1", 1, null]) {
        const invalid = { ...metadata, streams: [{ ...metadata.streams[0], nb_read_packets: value }] };
        assert.throws(() => parseFFprobeOutput(JSON.stringify(invalid)), /nb_read_packets/);
    }
});

test("rejects broken JSON and missing stream or format data", () => {
    assert.throws(() => parseFFprobeOutput("{"), SyntaxError);
    assert.throws(() => parseFFprobeOutput('{"streams":[]}'), /format/);
    assert.throws(() => parseFFprobeOutput(JSON.stringify({format: metadata.format})), /streams/);
});
