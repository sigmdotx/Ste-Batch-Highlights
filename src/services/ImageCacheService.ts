import { report } from "./RuntimeLog.js";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { CACHE_DIR } from "../config/CachePaths.js";

import type { CachedSteamGame } from "../models/CachedSteamGame.js";
import { error } from "node:console";


export async function downloadCachedSteamGameImages(cachedGame: CachedSteamGame): Promise<CachedSteamGame["images"]> {

    if (!cachedGame || !cachedGame.game) {
        throw new Error("Invalid cached game data");

    }

    const appId = cachedGame?.game?.appId;

    if (!appId || !/^[1-9]\d*$/.test(appId)) {
        throw new Error("Invalid cached game data");
    }

    const folderPath = join(CACHE_DIR, "images", "games", appId);

    await mkdir(folderPath, { recursive: true });

    const imageUrlHeader = cachedGame.game.headerImage ?? null;
    const imageUrlCapsule = cachedGame.game.capsuleImage ?? null;
    const imageUrlCapsuleV5 = cachedGame.game.capsuleImageV5 ?? null;

    //Return the three local image paths.
    return {
        header: await downloadImage(appId, folderPath, imageUrlHeader, "header.jpg"),
        capsule: await downloadImage(appId, folderPath, imageUrlCapsule, "capsule.jpg"),
        capsuleV5: await downloadImage(appId, folderPath, imageUrlCapsuleV5, "capsuleV5.jpg")
    };
}

async function downloadImage(appId: string, folderPath: string, url: string | null, fileName: string): Promise<string | null> {

    if (!url) { return null };

    const filePath = join(folderPath, fileName);
    const relativePath = `images/games/${appId}/${fileName}`;

    try {

        try {

            const file = await stat(filePath);
            if (file.isFile() && file.size > 0) {
                return relativePath;
            }
            if (!file.isFile()) {
                throw new Error("Image path is not a file");
            }

        } catch (error) {
            const nodeError = error as NodeJS.ErrnoException;

            if (nodeError.code !== "ENOENT") {
                throw error;
            }
        }

        // validate url
        const imageUrl = new URL(url);

        if (imageUrl.protocol !== "https:" || imageUrl.hostname !== "shared.akamai.steamstatic.com") {

            throw new Error("Invalid Steam image URL");

        }

        // validate image
        const responseHeader = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "error" });

        if (!responseHeader.ok) {
            throw new Error(`Image HTTP error: ${responseHeader.status}`)
        }

        const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
        const contentLength = responseHeader.headers.get("content-length");

        if (contentLength !== null && Number(contentLength) > MAX_IMAGE_SIZE) {

            throw new Error("Image exceeds size limit");

        }

        const contentType = responseHeader.headers.get("content-type");

        if (!contentType?.toLowerCase().startsWith("image/jpeg")) {
            throw new Error("Expected a JPEG image");
        }

        const arrayBuffer = await responseHeader.arrayBuffer();
        const imageBuffer = Buffer.from(arrayBuffer);

        if (imageBuffer.length === 0 || imageBuffer.length > 5 * 1024 * 1024 || imageBuffer[0] !== 0xff || imageBuffer[1] !== 0xd8 || imageBuffer[2] !== 0xff) {
            throw new Error("Invalid or oversized JPEG image");
        }

        await writeFile(filePath, imageBuffer);
        return relativePath;

    } catch (error) {

        report("warn", "artwork", error);
        return null;

    }

}
