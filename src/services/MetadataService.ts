import { report } from "./RuntimeLog.js";
import type { CachedSteamGame } from "../models/CachedSteamGame.js";
import { getSteamGame } from "../providers/SteamStoreProvider.js";
import { readGameCache, saveGameCache } from "./CacheManager.js";
import { downloadCachedSteamGameImages } from "./ImageCacheService.js";

export async function syncGameMetadata(appIds: string[]) : Promise<CachedSteamGame[]>{

    const cachedSteamGames : CachedSteamGame[] = [];


    for (const appId of appIds) {
    
            try {

                let cachedGame = await readGameCache(appId);
    
                if (cachedGame === null) {
    
    
                    // The steamGame is obtained with the SteamGame interface applied.
                    const gameDetails = await getSteamGame(appId);
    
                    // Check if gameDetails is null or undefined bc cachedGame not received null data in game properties
                    if (!gameDetails || gameDetails === null) {
    
                        continue;
    
                    }
                    cachedGame = {
                        game: gameDetails,
                        cachedAt: Date.now(),
                        images: {
                            header: null,
                            capsule: null,
                            capsuleV5: null
                        }
                    };

                    await saveGameCache(cachedGame);
                    
                }
    
                const images = await downloadCachedSteamGameImages(cachedGame);
    
                const imagesChanged = images.header !== cachedGame.images.header || images.capsule !== cachedGame.images.capsule || images.capsuleV5 !== cachedGame.images.capsuleV5;
    
                if (imagesChanged) {
                    cachedGame = {...cachedGame,images}
                    await saveGameCache(cachedGame);

                }

                cachedSteamGames.push(cachedGame);
    
            } catch (error) {

                report("warn", "metadata", error);

            }
    
    
        }


    return cachedSteamGames;
}