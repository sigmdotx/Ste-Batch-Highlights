import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CACHE_DIR } from "../config/CachePaths.js";
import { mediaExecutable, runProcess } from "./MediaProcessService.js";

const execute = promisify(execFile);
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const magic = Buffer.from("89504e470d0a1a0a", "hex");
const maxBytes = 2 * 1024 * 1024;
const sizes = { card: 480, avatar: 128, clip: 480 } as const;
type Kind = keyof typeof sizes;
type Resize = (source: Buffer, width: number) => Buffer | null;

function png(data: Buffer, width: number): boolean {
    return data.length >= 45 && data.length <= maxBytes && data.subarray(0, 8).equals(magic)
        && data.readUInt32BE(16) > 0 && data.readUInt32BE(16) <= width
        && data.readUInt32BE(20) > 0 && data.readUInt32BE(20) <= 2048
        && data.toString("ascii", data.length - 8, data.length - 4) === "IEND";
}

async function midpoint(path: string): Promise<Buffer> {
    const { stdout } = await runProcess("ffprobe", [
        "-v", "error", "-protocol_whitelist", "file", "-f", "mov",
        "-show_entries", "format=duration", "-of", "csv=p=0", path
    ], 4000);
    const duration = Number(stdout.trim());
    if (!Number.isFinite(duration) || duration <= 0) throw Error("Invalid MP4 duration");

    const result = await execute(mediaExecutable("ffmpeg"), [
        "-nostdin", "-v", "error", "-threads", "1", "-filter_threads", "1",
        "-ss", String(duration / 2), "-protocol_whitelist", "file", "-f", "mov", "-i", path,
        "-map", "0:V:0", "-an", "-frames:v", "1",
        "-vf", `scale=w='min(iw,${sizes.clip})':h=-1:flags=lanczos`,
        "-c:v", "png", "-threads", "1", "-f", "image2pipe", "pipe:1"
    ], { encoding: "buffer", windowsHide: true, timeout: 6000, maxBuffer: maxBytes });
    return result.stdout;
}

// Replace the signature and PNG together in one cache entry per resource.
export function createThumbnailCache(resize: Resize, root = join(CACHE_DIR, "thumbnails", "v1")) {
    const pending = new Map<string, Promise<Buffer | null>>();

    async function load(path: string, signature: string, width: number, generate: () => Promise<Buffer | null>) {
        const header = Buffer.from(signature, "hex");
        const offset = header.length + 32; // Include the PNG SHA-256 to detect disk corruption.
        try {
            const info = await lstat(path);
            if (info.isFile() && info.size <= maxBytes + offset) {
                const entry = await readFile(path);
                const bytes = entry.subarray(offset);
                if (entry.subarray(0, header.length).equals(header) && png(bytes, width)
                    && digest(bytes) === entry.toString("hex", header.length, offset)) return bytes;
            }
        } catch { /* Miss or unreadable cache. */ }

        const bytes = await generate();
        if (!bytes || !png(bytes, width)) return null;
        const temp = path + "." + randomUUID() + ".tmp";
        try {
            await mkdir(root, { recursive: true });
            await writeFile(temp, Buffer.concat([header, Buffer.from(digest(bytes), "hex"), bytes]), { flag: "wx" });
            await rename(temp, path);
        } catch {
            await unlink(temp).catch(() => {});
        }
        return bytes;
    }

    function cached(kind: Kind, id: string, signature: string, generate: () => Promise<Buffer | null>) {
        const file = join(root, kind + "-" + digest(id) + ".bin");
        const key = file + signature;
        const active = pending.get(key);
        if (active) return active;
        const job = load(file, signature, sizes[kind], generate)
            .finally(() => pending.delete(key));
        pending.set(key, job);
        return job;
    }

    async function image(kind: "card" | "avatar", id: string, source: Buffer) {
        return cached(kind, id, digest(source), async () => resize(source, sizes[kind]));
    }

    async function clip(path: string) {
        const stamp = async () => {
            const file = await lstat(path, { bigint: true });
            if (!file.isFile() || !file.size) throw Error("Missing MP4");
            return digest([file.size, file.mtimeNs, file.ctimeNs, file.ino].join(":"));
        };
        const version = await stamp();
        return cached("clip", path, version, async () => {
            const bytes = await midpoint(path);
            return await stamp() === version ? bytes : null;
        });
    }

    return { image, clip };
}
