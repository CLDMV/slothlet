/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_dropped_collected/dropped.mjs
 *	@Date: 2026-12-01T01:36:19-08:00 (1796117779)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:48:39-08:00 (1796118519)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, call it and drop it without `shutdown()`, then collect garbage. Prints one JSON line:
 * whether the instance's api was collected, which of the entry points slothlet's patches wrap are not as they were
 * before slothlet loaded, and whether the built-ins registry still has its wrappers installed. Run with `--expose-gc` and
 * the dev condition; the first argument is the runtime, the second the mode.
 * @module api_tests/api_test_dropped_collected/dropped
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";

// Entry points the patches wrap while an instance holds them, by name, as they are before slothlet loads.
const ENTRY_POINTS = [
	["globalThis.setTimeout", globalThis, "setTimeout"],
	["globalThis.queueMicrotask", globalThis, "queueMicrotask"],
	["globalThis.structuredClone", globalThis, "structuredClone"],
	["globalThis.Function", globalThis, "Function"],
	["Function.prototype.constructor", Function.prototype, "constructor"],
	["Function.prototype.toString", Function.prototype, "toString"],
	["Promise.prototype.then", Promise.prototype, "then"],
	["EventEmitter.prototype.on", EventEmitter.prototype, "on"],
	["Map.prototype.get", Map.prototype, "get"]
];
const before = new Map(ENTRY_POINTS.map(([name, host, key]) => [name, Reflect.getOwnPropertyDescriptor(host, key)]));

/**
 * The entry points that are not as they were before slothlet loaded.
 * @returns {string[]} Their names.
 */
function changed() {
	return ENTRY_POINTS.filter(([name, host, key]) => {
		const was = before.get(name);
		const now = Reflect.getOwnPropertyDescriptor(host, key);
		return was.value !== now.value || was.get !== now.get || was.set !== now.set;
	}).map(([name]) => name);
}

const slothlet = (await import("@cldmv/slothlet")).default;
const [runtime = "async", mode = "eager"] = process.argv.slice(2);
const registry = globalThis[Symbol.for("cldmv.slothlet.builtins")];
let collected = false;
const watch = new FinalizationRegistry(() => {
	collected = true;
});
let loaded = null;
await (async () => {
	const api = await slothlet({ base: path.join(path.dirname(fileURLToPath(import.meta.url)), "api"), runtime, mode, silent: true });
	await api.calls.ping();
	watch.register(api, "api");
	loaded = { changed: changed(), installed: registry?.status().installed ?? null };
})();

for (let round = 0; round < 40; round++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 20));
	if (collected && changed().length === 0 && registry?.status().installed !== true) break;
}
console.log(JSON.stringify({ loaded, collected, changed: changed(), installed: registry?.status().installed ?? null }));
process.exit(0);
