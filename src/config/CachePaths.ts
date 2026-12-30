import { join } from "node:path";
import { homedir } from "node:os";

const localAppData = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");

export const CACHE_DIR = join( localAppData, "steam_highlight_extractor","cache");