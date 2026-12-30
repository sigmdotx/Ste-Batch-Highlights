import test from "node:test";
import assert from "node:assert/strict";

import { checkExecutableAvailability, runProcess } from "../src/services/MediaProcessService.js";
import { checkDashSupport } from "../src/services/FFmpegService.js";

test("finds both media executables and the FFmpeg DASH demuxer", async () => {
    assert.ok(await checkExecutableAvailability("ffprobe"));
    assert.ok(await checkExecutableAvailability("ffmpeg"));
    assert.ok(await checkDashSupport());
});

test("preserves the failing command's exit code and stderr", async () => {
    await assert.rejects(runProcess("ffprobe", ["-invalid_option_for_test"], 5000),
        (error: unknown) => error instanceof Error &&
            "code" in error && typeof error.code === "number" && error.code !== 0 &&
            "stderr" in error && typeof error.stderr === "string" && error.stderr.length > 0
    );
});
