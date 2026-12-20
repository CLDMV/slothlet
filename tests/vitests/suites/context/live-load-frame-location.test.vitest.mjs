/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-load-frame-location.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:05:38-08:00 (1797667538)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which pending load a frame names when the frame is told by the location a file was imported from.
 *
 * @description
 * Frames come from code compiled under a `sourceURL`, so a frame's location is the one the row sets. A frame that
 * carries no instance tag (a `blob:` URL a resolver returned) names a load only when one load alone is of that
 * location; a load whose mount's location was never recorded is not of another mount's location; and of two loads of
 * one file pending across a reload, the frame's `_reload` stamp names the load made under it.
 *
 * @module tests/vitests/suites/context/live-load-frame-location
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadOnStack, createModuleLoad } from "#handlers/frame-placement";

/**
 * A stand-in loader that records one location per file and mount, answering as the real loader does.
 * @param {Array<[string, string, string]>} recorded - File path, mount ("" for none) and location.
 * @returns {object} The loader.
 */
function loaderOf(recorded) {
	return {
		importedLocationsFor(filePath, moduleID, exact = false) {
			const own = recorded.filter(([file]) => file === filePath);
			if (!own.length) return undefined;
			const hit = own.find(([, mount]) => mount === (moduleID ?? ""));
			if (moduleID != null && hit) return new Set([hit[2]]);
			if (exact && moduleID != null) return undefined;
			return new Set(own.map(([, , location]) => location));
		}
	};
}

/**
 * A pending load of `filePath` in an instance whose loader holds `recorded`.
 * @param {string} instanceID - The instance.
 * @param {string} filePath - The path the load started with.
 * @param {string|null} moduleID - The mount.
 * @param {Array<[string, string, string]>} recorded - The loader's records.
 * @param {string|null} [reload=null] - The stamp the load was made under.
 * @returns {object} The load.
 */
function load(instanceID, filePath, moduleID, recorded, reload = null) {
	return { slothlet: { instanceID, processors: { loader: loaderOf(recorded) } }, filePath, moduleID, reload };
}

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_live_load_frame_location/probe.mjs"
);
const PROBE_URL = pathToFileURL(PROBE).href;

/**
 * Call `loadOnStack` from a file imported under `query`, so the frame names that file's location.
 * @param {string} query - The query the file is imported under ("" for none).
 * @param {Array<object>} loads - The loads pending.
 * @returns {Promise<*>} What it answered.
 */
async function from(query, loads) {
	const { probe } = await import(/* @vite-ignore */ `${PROBE_URL}${query}`);
	return probe(loadOnStack, new Set(loads));
}

describe("a pending load told by the location its file was imported from", () => {
	it("a frame with no instance tag names the load when one load alone is of that location", async () => {
		const only = load("i1", "y/item.mjs", null, [["y/item.mjs", "", PROBE_URL]]);
		expect(await from("?one", [only])).toBe(only);
	});

	it("a frame with no instance tag names no load when several are of that location", async () => {
		const records = [["y/item.mjs", "", PROBE_URL]];
		const first = load("i1", "y/item.mjs", null, records);
		const second = load("i2", "y/item.mjs", null, records);
		expect(await from("?two", [first, second])).toBeNull();
	});

	it("a load whose mount's location was never recorded is not of another mount's location", async () => {
		const records = [["y/item.mjs", "m2", PROBE_URL]];
		const unrecorded = load("i1", "y/item.mjs", "m1", records);
		const own = load("i1", "y/item.mjs", "m2", records);
		expect(await from("?mount", [unrecorded, own])).toBe(own);
	});

	it("of two loads of one file across a reload, the frame's stamp names the load made under it", async () => {
		const before = load("i1", PROBE, null, [], "1");
		const after = load("i1", PROBE, null, [], "2");
		expect(await from("?_reload=2", [before, after])).toBe(after);
		expect(await from("?_reload=1", [after, before])).toBe(before);
		// A stamp no load carries leaves the first.
		expect(await from("?_reload=3", [before, after])).toBe(before);
	});

	it("a frame with no stamp names a load no reload made when one is among them", async () => {
		const reloaded = load("i1", PROBE, null, [], "2");
		const first = load("i1", PROBE, null, [], null);
		expect(await from("?nostamp", [reloaded, first])).toBe(first);
	});

	it("a load records the stamp it was made under", () => {
		expect(createModuleLoad({}, "y/item.mjs", null, 1797580800000).reload).toBe("1797580800000");
		expect(createModuleLoad({}, "y/item.mjs", null).reload).toBeNull();
	});
});
