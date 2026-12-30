import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { promisify } from "node:util";
import { createManifest } from "./manifest.fixture.js";

const execFileAsync = promisify(execFile);

export async function createDashRecording(t: TestContext): Promise<string> {

    const manifestPath = await createManifest(t);

    const directory = dirname(manifestPath);

    await execFileAsync("ffmpeg", [
        "-nostdin",
        "-v", "error",
        "-n",

        "-f", "lavfi",
        "-i", "color=c=black:s=160x90:r=10",

        "-f", "lavfi",
        "-i", "sine=frequency=440:sample_rate=48000",

        "-t", "2",

        "-c:v", "libx264",
        "-g", "10",

        "-c:a", "aac",

        "-f", "dash",
        "-seg_duration", "1",

        basename(manifestPath)

    ], {
        cwd: directory,
        windowsHide: true,
        timeout: 30000
    });

    const files = await readdir(directory);

    for (const id of [0, 1]) {

        assert.ok(
            files.includes(`init-stream${id}.m4s`),
            `Missing init for stream ${id}`
        );

        assert.ok(
            files.includes(`chunk-stream${id}-00001.m4s`),
            `Missing first chunk for stream ${id}`
        );

    }

    return manifestPath;
}
