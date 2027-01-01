/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_collected/export-release.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reload of a folder (or of a file's own path) lets go of, once a reference held to the old node is
 * kept, or dropped (#1446). The old node's export `f` (the node a read of `kept.f` gave) and the old plain object `box` are
 * registered with a FinalizationRegistry; the file is rewritten and reloaded; the reference is kept or dropped (with a
 * garbage collection before the folder loads again, or none); the folder loads; the collector runs. Prints
 * `<path> <hold> same:<bool|null> f:<bool> box:<bool> wrapper:<bool> live:<bool, the live ns.a node is the wrapper that was registered> answer:<what a fresh read of ns.a.f() gives>`. Run with `--expose-gc`; arguments: runtime, path, hold
 * (`held`, `dropped` or `gcfirst`).
 * @module api_tests/api_test_reload_kept_collected/export-release
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "../../src/lib/handlers/unified-wrapper.mjs";

const [runtime = "async", reloadPath = "ns", hold = "dropped"] = process.argv.slice(2);
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
const REWRITTEN =
	'export const box = {\n\tmark: "new",\n\tinner() {\n\t\treturn "new-inner";\n\t}\n};\nexport function f() {\n\treturn "new-f";\n}\n// rewritten so the reload re-imports\n';
const collected = { f: false, box: false, wrapper: false };
const registry = new FinalizationRegistry((which) => {
	collected[which] = true;
});
/**
 * Run the collector, yielding to the event loop between runs, until the check holds (the registry's callbacks are events of
 * the loop). The caller's wait is the test's own timeout; there is no fixed delay.
 * @param {function(): boolean} until - What to wait for.
 * @returns {Promise<void>}
 */
const rounds = async (count) => {
	for (let round = 0; round < count; round++) {
		globalThis.gc();
		await new Promise((resolve) => setImmediate(resolve));
	}
};
// What a reload of the folder lets go of is waited for; a reload of the file's own path keeps the node, so nothing is.
const expectRelease = reloadPath === "ns";
const collect = async (until) => {
	while (!until()) {
		globalThis.gc();
		await new Promise((resolve) => setImmediate(resolve));
	}
};
let api;
let kept;
let same = null;
let answer = null;
let live = null;
let oldWrapper = null; // a WeakRef: holding the wrapper strongly would make `live` true whatever the folder load did
await (async () => {
	api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
	await api.ns.a;
	kept = api.ns.a;
	registry.register(kept.f, "f");
	const wrapper = resolveWrapper(kept);
	oldWrapper = new WeakRef(wrapper);
	registry.register(wrapper, "wrapper");
	registry.register(await kept.box, "box");
	writeFileSync(path.join(BASE, "ns/a.mjs"), REWRITTEN);
	await api.slothlet.api.reload(reloadPath);
	if (hold !== "held") kept = null;
	if (hold === "gcfirst") await (expectRelease ? collect(() => collected.f) : rounds(20));
	await api.ns;
	const fresh = api.ns.a;
	await fresh;
	live = resolveWrapper(fresh) === oldWrapper.deref();
	if (kept) same = fresh === kept;
	kept = null;
	answer = await api.ns.a.f();
})();
if (hold === "gcfirst") await (expectRelease ? collect(() => collected.f && collected.box) : rounds(20));
console.log(
	`${reloadPath} ${hold} same:${same} f:${collected.f} box:${collected.box} wrapper:${collected.wrapper} live:${live} answer:${answer}`
);
process.exit(0);
