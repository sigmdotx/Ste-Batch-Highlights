import { randomUUID } from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function writeTemporaryManifest( manifestPath: string, xml: string ): Promise<string> {

    const directory = dirname(manifestPath);

    const fileName = `.steam-highlights-${randomUUID()}.mpd`;

    const temporaryPath = join(directory, fileName);

    const file = await open(temporaryPath, "wx");

    try {
        try {
            await file.writeFile(xml, "utf8");
        } finally {
            await file.close();
        }
    } catch (error) {
        await unlink(temporaryPath).catch(() => {});
        throw error;
    }

    return temporaryPath;
}