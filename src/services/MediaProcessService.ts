import { getEnvironmentData } from "node:worker_threads";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ProcessResult } from "../models/ProcessResult.js";

const execFileAsync = promisify(execFile);
type MediaExecutable = "ffmpeg" | "ffprobe";

// The Windows desktop app resolves these paths before starting the library or its batch workers.
export function mediaExecutable(name: MediaExecutable): string {
    const pair = getEnvironmentData("ste-batch.tools") as Record<MediaExecutable, string> | null | undefined;
    if (pair === null) {
        throw Object.assign(new Error("Media tools unavailable"), { code: "ENOENT" });
    }
    return pair?.[name] ?? name;
}

// Non-zero exits, timeouts and buffer overflows reject with the native process error.
export async function runProcess(
    executable: MediaExecutable,
    args: readonly string[],
    timeoutMs: number
): Promise<ProcessResult> {
    return execFileAsync(mediaExecutable(executable), args, {
        shell: false,
        windowsHide: true,
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024
    });
}

export async function checkExecutableAvailability(executable: MediaExecutable): Promise<boolean> {
    try {
        const { stdout } = await runProcess(executable, ["-version"], 5000);
        return stdout.includes(`${executable} version`);
    } catch (error) {
        if (isUnavailable(error)) return false;
        throw error;
    }
}

export function isUnavailable(error: unknown): boolean {
    return error instanceof Error && "code" in error &&
        (error.code === "ENOENT" || typeof error.code === "number");
}
