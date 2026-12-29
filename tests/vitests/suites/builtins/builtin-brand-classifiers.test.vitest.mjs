/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/builtin-brand-classifiers.test.vitest.mjs
 *	@Date: 2026-11-30T21:19:11-08:00 (1796102351)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:36-08:00 (1798581036)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Classifiers on another module's data answer as on the value itself, and answer an unloaded lazy node
 * from its stand-in.
 *
 * @description
 * `ArrayBuffer.isView`, `Error.isError` (where the engine has it), `Object.prototype.toString` and the `%TypedArray%`
 * tag getter, called with each covered kind of the owner's values through every route of the harness: the plain twin's
 * answer. `Object.prototype.toString` is the language's own by default (#981 D4), so a caller holding a node or a view
 * gets what it answers for a Proxy (`[object Object]` for a kind tagged only by its slot), one holding the object the
 * plain answer; its rows run again with the registry's wrapper turned on, where every caller gets the plain answer. In
 * lazy mode, a classifier called on a node whose file hasn't loaded yet answers from the stand-in, never the kind
 * the file will hold (D8); a receiver-checked member call on it gets the language's refusal, and once the file has
 * loaded the member call and the classifier give the plain answers. The data lives one folder below the `lazyowner`
 * mount (`lazyowner/inner/inner.mjs`), so mounting the module loads none of it. Reading the node off its folder's
 * stand-in starts that folder's load (a member read of a stand-in does), and every load finishes asynchronously, so a
 * load count taken right after the classifier can't tell whether the classifier started one; the suite doesn't check
 * it. The count is per instance.
 * @module tests/vitests/suites/builtins/builtin-brand-classifiers
 */

import { describe, it, expect, afterEach } from "vitest";
import { PERMISSIONS, familySuite, loadBrandInstance, rowsModule } from "../../setup/builtin-brand-harness.mjs";

const rows = await rowsModule();

familySuite("classifiers", rows);

// The registry's `Object.prototype.toString` wrapper, shipped off, turned on for its own rows: every caller gets the
// plain answer, a node and a view included.
familySuite("classifiers", rows, { objectToStringWrap: true, filter: (row) => row.name === "toString" });

const LOADS = Symbol.for("cldmv.test.builtinBrand.loads");
const loads = () => globalThis[LOADS] ?? 0;

/**
 * Classifier calls on an unloaded node, each with the receiver-checked member call on it (none for an error, whose
 * prototype has no such member) and the plain twin of both.
 */
const LAZY_ROWS = [
	{ kind: "u8", classify: (v) => ArrayBuffer.isView(v), load: (v) => Uint8Array.prototype.at.call(v, 0) },
	{ kind: "dv", classify: (v) => ArrayBuffer.isView(v), load: (v) => DataView.prototype.getUint8.call(v, 0) },
	{ kind: "u8", classify: (v) => Object.prototype.toString.call(v), load: (v) => Uint8Array.prototype.at.call(v, 0) },
	{ kind: "date", classify: (v) => Object.prototype.toString.call(v), load: (v) => Date.prototype.getTime.call(v) },
	{
		kind: "ab",
		classify: (v) => Object.prototype.toString.call(v),
		load: (v) => Reflect.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength").get.call(v)
	},
	...(typeof Error.isError === "function" ? [{ kind: "err", classify: (v) => Error.isError(v), load: null }] : [])
].map((row, index) => ({ ...row, id: `${index}: ${row.kind}` }));

const lazyConfigs = ["async", "live"].flatMap((runtime) =>
	PERMISSIONS.map((entry) => ({ mode: "lazy", runtime, ...entry, label: `lazy / ${runtime} / ${entry.name}` }))
);

/**
 * Let a load that was started run: an import and the file's evaluation take a few turns.
 * @returns {Promise<void>}
 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

/**
 * Wait until the counted file has been evaluated and its node has settled.
 * @returns {Promise<void>}
 */
async function loaded() {
	for (let tries = 0; tries < 200 && loads() === 0; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
	await settle();
}

describe.each(lazyConfigs)("classifiers on an unloaded lazy node > $label", (config) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it.each(LAZY_ROWS.map((row) => [row.id, row]))(
		"%s: a classifier answers an unloaded node from its stand-in; the plain answers follow the load",
		async (_id, row) => {
			const plain = rows.MAKE[row.kind]();
			const expectedAfter = rows.shape(row.classify(plain));
			globalThis[LOADS] = 0;
			api = await loadBrandInstance(config);
			await settle();
			expect(loads(), "mounting the module loads none of its data").toBe(0);
			const node = api.lazyowner.inner[row.kind];
			// Not the plain answer: the node had not loaded when it was classified.
			expect(rows.shape(row.classify(node)), "the classifier answers from the stand-in").not.toEqual(expectedAfter);
			// No load count here: reading `.inner` above already started the folder's load, which finishes asynchronously.
			if (row.load !== null) expect(() => row.load(node), "a receiver-checked call before the load is refused").toThrow(TypeError);
			await loaded();
			expect(loads(), "the file loaded once").toBe(1);
			if (row.load !== null) expect(rows.shape(row.load(api.lazyowner.inner[row.kind]))).toEqual(rows.shape(row.load(plain)));
			expect(rows.shape(row.classify(api.lazyowner.inner[row.kind]))).toEqual(expectedAfter);
		}
	);
});
