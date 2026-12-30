import { test } from "node:test";
import assert from "node:assert/strict";
import { getEnvironmentData, setEnvironmentData, Worker } from "node:worker_threads";
import { once } from "node:events";
import { mediaExecutable, checkExecutableAvailability } from "../src/services/MediaProcessService.js";

test("desktop media paths reach workers and a declined download disables PATH fallback", async t => {
    const key = "ste-batch.tools";
    const previous = getEnvironmentData(key);
    t.after(() => setEnvironmentData(key, previous));
    setEnvironmentData(key, undefined);
    assert.equal(mediaExecutable("ffmpeg"), "ffmpeg");

    const tools = { ffmpeg: "C:/Media Tools/ffmpeg.exe", ffprobe: "C:/Media Tools/ffprobe.exe" };
    setEnvironmentData(key, tools);
    assert.equal(mediaExecutable("ffmpeg"), tools.ffmpeg);
    assert.equal(mediaExecutable("ffprobe"), tools.ffprobe);
    const worker = new Worker(`
        const { parentPort, getEnvironmentData } = require("node:worker_threads");
        parentPort.postMessage(getEnvironmentData("ste-batch.tools"));
    `, { eval: true, execArgv: [] });
    t.after(async () => { await worker.terminate(); });
    assert.deepEqual(await once(worker, "message"), [tools]);

    setEnvironmentData(key, null);
    assert.equal(await checkExecutableAvailability("ffprobe"), false);
    assert.throws(() => mediaExecutable("ffmpeg"), { code: "ENOENT" });
});
