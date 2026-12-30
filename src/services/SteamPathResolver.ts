import { report } from "./RuntimeLog.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { readdir } from "node:fs/promises";
import { stat } from "node:fs/promises";

const execFileAsync = promisify(execFile);

export async function detectSteamInstallPath(): Promise<string | null> {
    try {

        const registry = process.platform === "win32"
            ? join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe")
            : "reg";
        const { stdout } = await execFileAsync(registry, ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], { windowsHide: true });
        const match = stdout.match(/^\s*SteamPath\s+REG_\w+\s+(.+)$/im);
        const steamPath = match?.[1]?.trim();

        if (!steamPath) {
            return null;
        }
        await access(join(steamPath, "steam.exe"));
        return steamPath;
    } catch (error) {
        report("warn", "steam", error);
        return null;
    }
}

export async function discoverRecordingPaths(steamPath: string, accountId?: string): Promise<string[]> {

    const userdataPath = join(steamPath, "userdata");
    const entries = await readdir(userdataPath, { withFileTypes: true });
    const recordingPaths: string[] = [];


    for (const entry of entries) {
        if ( accountId !== undefined && entry.name !== accountId ) {
            continue;
        }
        // Skip custom games stored under account zero.
        if (!entry.isDirectory() || entry.name === "0") {

            continue;
        }
        try {
            const recordingPath = join(userdataPath, entry.name, "gamerecordings");
            const info = await stat(recordingPath);

            if (info.isDirectory()) {
                recordingPaths.push(recordingPath);
            }

        } catch (error) {
            const nodeError = error as NodeJS.ErrnoException;
            if (nodeError.code === 'ENOENT') {
                continue;
            }
            throw error;
        }
    }

    return recordingPaths;
}