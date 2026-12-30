import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { adaptManifest } from "../src/services/ManifestAdapterService.js";
import { createManifest } from "./fixtures/manifest.fixture.js";

test("adds duration when Period has no duration", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0" start="PT0S"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await adaptManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_mediaPresentationDuration": "PT30S",
            Period: {
                "@_id": "0",
                "@_start": "PT0S",
                "@_duration": "PT30S"
            }
        }
    });
});

test("preserves existing Period duration", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0" duration="PT25S"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await adaptManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_mediaPresentationDuration": "PT30S",
            Period: {
                "@_id": "0",
                "@_duration": "PT25S"
            }
        }
    });
});

test("preserves Period duration when MPD duration is missing", async (t) => {

    const xml = `
        <MPD>
            <Period id="0" duration="PT25S"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await adaptManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            Period: {
                "@_id": "0",
                "@_duration": "PT25S"
            }
        }
    });
});

test("rejects when both durations are missing", async (t) => {

    const xml = `
        <MPD>
            <Period id="0"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => adaptManifest(manifestPath),
        {
            message: `Missing manifest duration: ${manifestPath}`
        }
    );
});

test("replaces empty Period duration with MPD duration", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0" duration=""/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await adaptManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_mediaPresentationDuration": "PT30S",
            Period: {
                "@_id": "0",
                "@_duration": "PT30S"
            }
        }
    });
});

test("rejects when MPD duration is empty and Period duration is missing", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="">
            <Period id="0"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    await assert.rejects(
        () => adaptManifest(manifestPath),
        {
            message: `Missing manifest duration: ${manifestPath}`
        }
    );
});

test("preserves timing and segment information in a partial recording", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT23M31.876S">
            <Period id="0" start="PT9M54.0S">
                <AdaptationSet contentType="video">
                    <Representation id="0">
                        <SegmentTemplate
                            timescale="1000000"
                            duration="3000000"
                            startNumber="199"
                        />
                    </Representation>
                </AdaptationSet>
            </Period>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const result = await adaptManifest(manifestPath);

    assert.deepEqual(result, {
        MPD: {
            "@_mediaPresentationDuration": "PT23M31.876S",
            Period: {
                "@_id": "0",
                "@_start": "PT9M54.0S",
                "@_duration": "PT23M31.876S",
                AdaptationSet: {
                    "@_contentType": "video",
                    Representation: {
                        "@_id": "0",
                        SegmentTemplate: {
                            "@_timescale": "1000000",
                            "@_duration": "3000000",
                            "@_startNumber": "199"
                        }
                    }
                }
            }
        }
    });
});

test("does not modify the original manifest file", async (t) => {

    const xml = `
        <MPD mediaPresentationDuration="PT30S">
            <Period id="0"/>
        </MPD>
    `;

    const manifestPath = await createManifest(t, xml);

    const originalContent = await readFile(manifestPath);

    await adaptManifest(manifestPath);

    const currentContent = await readFile(manifestPath);

    assert.deepEqual(currentContent, originalContent);
});