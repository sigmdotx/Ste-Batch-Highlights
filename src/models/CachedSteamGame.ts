import type { SteamGame } from "./SteamGame.js";

export interface CachedSteamGame {
    game: SteamGame;
    cachedAt: number;
    // Local route to the cached images, if available
    images: {
        header: string | null;
        capsule: string | null;
        capsuleV5: string | null;
    };
}