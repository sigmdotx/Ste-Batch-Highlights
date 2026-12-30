export interface SteamGame {
    appId: string;
    name: string;
    headerImage: string | null;
    capsuleImage: string | null;
    capsuleImageV5: string | null;
    source: "steam" | "shortcut" | "unknown";
}