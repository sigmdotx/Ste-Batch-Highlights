import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { join, parse } from "node:path";
import { homedir } from "node:os";

import { CACHE_DIR } from "../config/CachePaths.js";

import { CachedSteamGameSchema } from "../schemas/CachedSteamGameSchema.js";

import type { CachedSteamGame } from "../models/CachedSteamGame.js";



export async function saveGameCache(cachedGame: CachedSteamGame): Promise<void> {

    // check if cachedGame is valid
    if (!cachedGame || !cachedGame.game || !cachedGame.game.appId) {
        throw new Error("Invalid cached game data");

    }

    if (!cachedGame?.game?.appId) {
        throw new Error("Invalid cached game data");
    }

    const appId = cachedGame.game.appId;

    

    if (!/^[1-9]\d*$/.test(appId)) {
        throw new Error("Invalid game ID");
    }

    const folderPath = join(CACHE_DIR, "games");
    await mkdir(folderPath, { recursive: true });

    const gamePath = join(folderPath, `${appId}.json`);
    const jsonString = JSON.stringify(cachedGame, null, 2);

    await writeFile(gamePath, jsonString, "utf-8");

}

export async function readGameCache(appId: string): Promise<CachedSteamGame | null> {

    const folderPath = join(CACHE_DIR, "games");
    const gamePath = join(folderPath, `${appId}.json`);

    try {
        const gamesCached = await readFile(gamePath, "utf-8");
        const parsedJson: unknown = JSON.parse(gamesCached);

        const validation = CachedSteamGameSchema.safeParse(parsedJson);

        if (!validation.success) {
            throw new Error(`Invalid cache data for AppID ${appId}`);
        }

        if (validation.data.game.appId !== appId) {
            throw new Error(`Cache AppID mismatch: ${appId}`);
        }

        return validation.data;


    } catch (error) {
        const nodeError = error as NodeJS.ErrnoException;

        if (nodeError.code === "ENOENT") {
            return null;
        }

        throw error;
    }
}