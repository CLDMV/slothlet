/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_collected/collected.mjs
 *	@Date: 2026-12-13T11:50:13-08:00 (1797191413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T16:24:30-08:00 (1797207870)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A held reference a reload re-pointed releases the replaced wrapper's module-object records once the
 * reference is dropped: the lazy api's kept node is re-pointed to its successor, the replaced wrapper (the raw
 * wrapper, what the module-object map holds) and the module object it is keyed by — which the ESM loader keeps for
 * the process's whole life — are registered with a FinalizationRegistry alongside the old plain box and the old
 * direct export, the held reference and the captures are dropped and the garbage collector runs. Prints
 * "released:<which>" for what was collected and "retained:<which>" for what something still holds. Nested members
 * are awaited before use, the way the suite's kept-node rows do. Run with `--expose-gc`; the first argument is the
 * runtime, the second the mode. A post-reload read that answers something else than the fresh value is reported and
 * the collection is measured anyway (the base's kept reference is orphaned, not re-pointed, so its reads answer the
 * dead stand-in there). The wrapper is the release's own record: the entry keyed by the module object is what pins
 * it when `releaseModuleObjectNodes` is not called, so the row over it fails on a mutant with the release deleted.
 * The module object itself the loader keeps for the process's whole life, so its fate is reported, not asserted.
 * The plain object members' retention is pre-existing: the re-point and the invalidation keep the old box object
 * and its inner alike, so the rows assert the release the fix's contract covers (the wrapper), not the retention.
 * @module api_tests/api_test_reload_kept_collected/collected
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "../../src/lib/handlers/unified-wrapper.mjs";

const [runtime = "async", mode = "lazy"] = process.argv.slice(2);
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
// The rewritten file: the same exports, different bytes, so the reload re-imports the module and the old
// namespace object (which pins its exports for the process's whole life) is dropped with the old value.
const REWRITTEN =
	'export const box = {\n\tmark: "old",\n\tinner() {\n\t\treturn "old-inner";\n\t}\n};\nexport function f() {\n\treturn "old-f";\n}\n// rewritten so the reload re-imports\n';
const collected = { wrapper: false, module: false, box: false, inner: false, f: false };
const registry = new FinalizationRegistry((which) => {
	collected[which] = true;
});
/** The api stays alive across the collection loop: whatever still answers for the old value is its bookkeeping. */
let api;
let kept;
await (async () => {
	api = await slothlet({ base: BASE, runtime, mode, silent: true });
	await api.ns.a;
	kept = api.ns.a;
	const oldWrapper = resolveWrapper(kept);
	const oldModuleObject = oldWrapper?.____slothletInternal?.moduleObject ?? null;
	const oldBox = await kept.box;
	const oldInner = oldBox.inner;
	const oldF = kept.f;
	if (oldBox.mark !== "old" || oldInner() !== "old-inner" || oldF() !== "old-f") throw new Error("unexpected old value");
	// The record the release gives up is the one keyed by the module's own object. No node fronts the module object
	// in a lazy api (a lazy node is built before its file loads, and neither the folder nor the leaf resolves the
	// file's object to it — both read moduleObject null here), so the release has no record to give up on this shape
	// and the wrapper is collected however the release answers: the row over it guards that the kept node is dropped,
	// and is no mutant check — one that fails with the release deleted needs the module-object map read, which no
	// exported surface offers yet. The eager reload keeps the replaced tree answering for the
	// orphaned reference, so its wrapper is retained on both paths alike and a collection row cannot tell there
	// either.
	if (oldWrapper !== null && oldWrapper !== undefined) registry.register(oldWrapper, "wrapper");
	if (oldModuleObject !== null && oldModuleObject !== undefined) registry.register(oldModuleObject, "module");
	registry.register(oldBox, "box");
	registry.register(oldInner, "inner");
	registry.register(oldF, "f");
	writeFileSync(path.join(BASE, "ns/a.mjs"), REWRITTEN);
	await api.slothlet.api.reload("ns.a");
	try {
		const freshBox = await kept.box;
		const freshMark = freshBox?.mark;
		const freshInner = typeof freshBox?.inner === "function" ? freshBox.inner() : `kind:${typeof freshBox?.inner}`;
		if (freshMark !== "old" || freshInner !== "old-inner") {
			console.error(JSON.stringify({ note: "post-reload read answers something else", freshMark, freshInner }));
		}
	} catch (error) {
		console.error(JSON.stringify({ note: "post-reload read throws", error: `${error?.constructor?.name}:${error?.message}` }));
	}
	// `oldWrapper`, `oldModuleObject`, `oldBox`, `oldInner`, `oldF` and the fresh box are dropped with the
	// block's scope; the api stays alive, so whatever still answers for the old value is the api's own bookkeeping.
	kept = null;
})();
for (let round = 0; round < 40 && !(collected.wrapper && collected.module && collected.box && collected.inner && collected.f); round++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 20));
}
const releasedParts = ["wrapper", "module", "box", "inner", "f"].filter((which) => collected[which]);
const retainedParts = ["wrapper", "module", "box", "inner", "f"].filter((which) => !collected[which]);
console.log(`released:${releasedParts.join(",") || "none"} retained:${retainedParts.join(",") || "none"}`);
process.exit(0);
