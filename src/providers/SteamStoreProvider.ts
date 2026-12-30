import type { SteamGame } from "../models/SteamGame.js";


export async function getSteamGame(appId: string): Promise<SteamGame | null> {

    if (!/^[1-9]\d*$/.test(appId) || BigInt(appId) > 4294967295n) { return null; }

    const url = new URL("https://store.steampowered.com/api/appdetails");
    url.searchParams.set("appids", appId);
    url.searchParams.set("l", "spanish");

    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });

        if (!response.ok) { throw new Error(`HTTP error! status: ${response.status}`); }

        const json: unknown = await response.json();
        if (typeof json !== "object" || json === null) { return null; }

        const game = (json as Record<string, unknown>)[appId];
        if (typeof game !== "object" || game === null) { return null; }

        const result = game as Record<string, unknown>;
        if (result.success !== true) { return null; }

        const data = result.data;
        if (typeof data !== "object" || data === null) { return null; }

        const details = data as Record<string, unknown>;
        if (typeof details.name !== "string") { return null; }

        return {
            appId,
            name: details.name,
            headerImage: typeof details.header_image === "string" ? details.header_image : null,
            capsuleImage: typeof details.capsule_image === "string" ? details.capsule_image : null,
            capsuleImageV5: typeof details.capsule_imagev5 === "string" ? details.capsule_imagev5 : null,
            source: "steam"
        };

    } catch (error) {
        throw new Error(
            `No fue posible consultar Steam Store para ${appId}`,
            { cause: error }
        );
    }

}