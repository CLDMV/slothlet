/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/builtin-brand-classifiers.test.vitest.mjs
 *	@Date: 2026-11-30T21:19:11-08:00 (1796102351)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T02:22:04-08:00 (1796120524)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Classifiers on another module's data answer as on the value itself, and never load a lazy node.
 *
 * @description
 * `ArrayBuffer.isView`, `Error.isError` (where the engine has it), `Object.prototype.toString` and the `%TypedArray%`
 * tag getter, called with each covered kind of the owner's values through every route of the harness: the plain twin's
 * answer. `Object.prototype.toString` is the language's own by default (#981 D4), so a caller holding a node or a view
 * gets what it answers for a Proxy (`[object Object]` for a kind tagged only by its slot), one holding the object the
 * plain answer; its rows run again with the registry's wrapper turned on, where every caller gets the plain answer. In
 * lazy mode, a classifier called on a node of a module that hasn't loaded yet leaves it unloaded (D8); the
 * first receiver-checked member call loads it, and from then on the classifier gives the plain answer. The load count
 * is per process (the module's file evaluates once), so it shows that classifying loads nothing, not each load.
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

/** Classifier calls on an unloaded node, each with the member call that loads it and the plain twin of both. */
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
	...(typeof Error.isError === "function"
		? [
				{
					kind: "err",
					classify: (v) => Error.isError(v),
					load: (v) => Object.prototype.toString.call(v) && Error.prototype.toString.call(v)
				}
			]
		: [])
].map((row, index) => ({ ...row, id: `${index}: ${row.kind}` }));

const lazyConfigs = ["async", "live"].flatMap((runtime) =>
	PERMISSIONS.map((entry) => ({ mode: "lazy", runtime, ...entry, label: `lazy / ${runtime} / ${entry.name}` }))
);

describe.each(lazyConfigs)("classifiers on an unloaded lazy node > $label", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it.each(LAZY_ROWS.map((row) => [row.id, row]))("%s: classifying does not load the node; a member call does", async (_id, row) => {
		const plain = rows.MAKE[row.kind]();
		const expectedAfter = rows.shape(row.classify(plain));
		const expectedLoad = rows.shape(row.load(plain));
		api = await loadBrandInstance(config);
		const before = loads();
		const node = api.lazyowner[row.kind];
		expect(loads()).toBe(before);
		row.classify(node);
		expect(loads()).toBe(before);
		// A lazy node loads asynchronously; the call may hand back a promise of the answer.
		expect(rows.shape(await row.load(node))).toEqual(expectedLoad);
		expect(rows.shape(row.classify(api.lazyowner[row.kind]))).toEqual(expectedAfter);
	});
});
