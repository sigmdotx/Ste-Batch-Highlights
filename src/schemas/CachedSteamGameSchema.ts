import { z } from "zod";

export const CachedSteamGameSchema = z.object({
    game: z.object({
        appId: z.string().regex(/^[1-9]\d*$/),
        name: z.string(),
        headerImage: z.string().nullable(),
        capsuleImage: z.string().nullable(),
        capsuleImageV5: z.string().nullable(),
        source: z.enum(["steam", "shortcut", "unknown"])
    }),

    cachedAt: z.number().int().nonnegative(),

    images: z.object({
        header: z.string().nullable(),
        capsule: z.string().nullable(),
        capsuleV5: z.string().nullable()
    })
});
