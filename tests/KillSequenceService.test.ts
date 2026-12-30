import test from "node:test";
import assert from "node:assert/strict";
import { buildKillSequences } from "../src/services/KillSequenceService.js";
import { classifyTimeline, type TimelineEvent } from "../src/services/TimelineEventService.js";

const timeline = {
    accountId: "100", appId: "1422450", date: "20260101", time: "010101",
    fileName: "timeline_142245020260101_010101.json", filePath: "/steam/a/timeline.json"
};

function event(id: string, timeMs: number | null, kind: TimelineEvent["kind"] = "kill"): TimelineEvent {
    return { timeline, kind, timeMs, entry: { type: "event", time: String(timeMs), id } };
}

test("empty timelines and single kills have no sequences", () => {
    for (const input of [[], [event("a", 0)]]) {
        assert.deepEqual(buildKillSequences(input), { multikills: [], streaks: [] });
    }
});

test("groups the three Deadlock kills in 7627 ms without emitting partial doubles", () => {
    const raw = {
        daterecorded: "1", starttime: "0", endtime: "3000000",
        entries: ["2879895", "2885833", "2887522"].map((time, index) => ({
            id: String(index + 88), time, type: "event", description: "Has eliminado a Rival"
        }))
    };
    const result = buildKillSequences(classifyTimeline(timeline, raw));
    const expected = [{ timeline, count: 3, startTimeMs: 2879895, endTimeMs: 2887522, eventIds: ["88", "89", "90"] }];
    assert.deepEqual(result.multikills, expected);
    assert.deepEqual(result.streaks, expected);
});

test("uses an inclusive gap between consecutive kills, including a kill at zero", () => {
    const result = buildKillSequences([event("a", 0), event("b", 10000), event("c", 20000)]);
    assert.deepEqual(result.multikills.map(s => s.count), [3]);
});

test("a gap breaks a multikill but preserves the streak", () => {
    const events = [event("a", 0), event("b", 2000), event("c", 4001), event("d", 4100)];
    const result = buildKillSequences(events, 2000);
    assert.deepEqual(result.multikills.map(s => s.eventIds), [["a", "b"], ["c", "d"]]);
    assert.deepEqual(result.streaks.map(s => s.count), [4]);
});

for (const kind of ["death", "respawn", "round_start"] as const) {
    test(kind + " closes both sequences and starts fresh", () => {
        const result = buildKillSequences([
            event("1", 1), event("2", 2), event("3", 3, kind), event("4", 4), event("5", 5)
        ]);
        for (const list of [result.streaks, result.multikills]) {
            assert.deepEqual(list.map(s => s.eventIds), [["1", "2"], ["4", "5"]]);
        }
    });
}

test("orders CS2 events by time before applying death boundaries without mutating input", () => {
    const input = [
        event("11", 206742), event("12", 219213, "objective"),
        event("13", 225821, "death"), event("14", 221554)
    ].map(e => ({ ...e, timeline: { ...timeline, appId: "730" } }));
    const before = structuredClone(input);
    const result = buildKillSequences(input);
    assert.deepEqual(result.streaks.map(s => s.eventIds), [["11", "14"]]);
    assert.deepEqual(result.multikills, []);
    assert.deepEqual(input, before);
});

test("separates users, games and source paths even with matching event IDs", () => {
    const sources = [timeline, { ...timeline, appId: "730" },
        { ...timeline, accountId: "200" }, { ...timeline, filePath: "/steam/b/timeline.json" }];
    const input = ["a", "b"].flatMap((id, time) =>
        sources.map(source => ({ ...event(id, time), timeline: source })));
    const result = buildKillSequences(input);
    for (const list of [result.streaks, result.multikills]) {
        assert.deepEqual(list.map(s => s.timeline), sources);
        assert.ok(list.every(s => s.count === 2));
    }
});

test("ignores invalid timestamps, duplicate kill IDs and unrelated events", () => {
    const result = buildKillSequences([
        event("x", null), event("y", -1), event("z", NaN), event("a", 1), event("a", 2),
        event("c", 3, "assist"), event("d", 4, "unknown"), event("b", 5)
    ]);
    for (const list of [result.streaks, result.multikills]) {
        assert.deepEqual(list.map(s => s.eventIds), [["a", "b"]]);
    }
});

test("preserves input order for events with identical timestamps", () => {
    const events = [event("a", 1), event("d", 1, "death"), event("b", 1)];
    assert.deepEqual(buildKillSequences(events).streaks, []);
});

test("rejects zero, negative, fractional and unsafe gaps", () => {
    for (const gap of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => buildKillSequences([], gap), RangeError);
    }
});
