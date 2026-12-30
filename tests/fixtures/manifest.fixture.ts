import type { TestContext } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function createManifest( t: TestContext, content?: string ): Promise<string> {

    const directory = await mkdtemp(
        join(tmpdir(), "steam-manifest-")
    );

    t.after(async () => {
        await rm(directory, {
            recursive: true,
            force: true
        });
    });

    const manifestPath = join(directory, "session.mpd");

    if (content !== undefined) {
        await writeFile(manifestPath, content, "utf-8");
    }

    return manifestPath;
}