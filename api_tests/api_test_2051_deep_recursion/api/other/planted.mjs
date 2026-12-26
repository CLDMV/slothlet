/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/other/planted.mjs
 *	@Date: 2026-12-23T02:32:09-08:00 (1798021929)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T09:04:06-08:00 (1798218246)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Another module that plants its own raw closures on a global, by itself and not through the host, so
 * slothlet never wraps them: a reader's call runs them, and the read each makes is this module's (#2051, #597).
 */
import { isDeepStrictEqual, inspect } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * A plain twin of `deep.d300`, built in this module.
 * @type {object}
 */
const TWIN = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/**
 * The globals the closures are planted under. The reader's call runs them by these names.
 * @type {Record<string, string>}
 */
export const PLANTED = {
	compare: "SLOTHLET_2051_PLANTED_P",
	compareNode: "SLOTHLET_2051_PLANTED_G",
	compareShallow: "SLOTHLET_2051_PLANTED_S",
	copied: "SLOTHLET_2051_PLANTED_C",
	print: "SLOTHLET_2051_PLANTED_I",
	queued: "SLOTHLET_2051_PLANTED_Q",
	walk: "SLOTHLET_2051_PLANTED_W"
};

/**
 * A plain twin of `deep.d2`, built in this module.
 * @type {object}
 */
const TWIN2 = { n: { leaf: 1 } };

/**
 * The global the queued-job closure's answer is left under, and the global the job's closure is planted under.
 * @type {Record<string, string>}
 */
export const QUEUED = { job: "SLOTHLET_2051_QUEUED_JOB", result: "SLOTHLET_2051_QUEUED_RESULT" };

/**
 * The globals the awaited-job rows use: the job the reader awaits, queued by this module with a bound
 * built-in (#2051).
 * @type {{job: string}}
 */
export const AWAITED = { job: "SLOTHLET_2051_AWAITED_JOB" };

/**
 * Plant this module's raw closures on the globals: a deep comparison of `deep.d300` against the twin, the same
 * comparison of a node handed in, a print of it at unlimited depth, and a hand walk to its innermost member. Each is
 * a function of this file's own, held by the global alone — whoever runs it runs this module's code (#2051).
 * @returns {void} Nothing.
 */
export function plant() {
	globalThis[PLANTED.compare] = () => isDeepStrictEqual(self.deep.d300, TWIN);
	globalThis[PLANTED.compareNode] = (node) => isDeepStrictEqual(node, TWIN);
	globalThis[PLANTED.print] = () => inspect(self.deep.d300, { depth: Infinity }).includes("leaf: 1");
	globalThis[PLANTED.compareShallow] = () => isDeepStrictEqual(self.deep.d2, TWIN2);
	globalThis[PLANTED.queued] = (deep) => {
		globalThis[QUEUED.result] = undefined;
		Promise.resolve()
			.then(inspect.bind(null, deep ? self.deep.d300 : self.deep.d2, { depth: Infinity }))
			.then((text) => {
				globalThis[QUEUED.result] = text.includes("leaf: 1");
			})
			.catch((error) => {
				globalThis[QUEUED.result] = error?.code ?? String(error);
			});
		return "queued";
	};
	globalThis[PLANTED.walk] = () => {
		let node = self.deep.d300;
		for (let index = 0; index < 300; index++) node = node.n;
		return node.leaf;
	};
}

/**
 * Take the planted closures off the globals.
 * @returns {void} Nothing.
 */
export function uproot() {
	for (const key of Object.values(PLANTED)) delete globalThis[key];
	delete globalThis[AWAITED.job];
}

/**
 * Plant the job the reader awaits: a bound built-in (`util.inspect`, or `Reflect.defineProperty` bound to the
 * denied member) queued by this module, whose walk reaches the denied member at the bottom of a run of Node's
 * own frames (#2051). The form names what the walk does at the bottom: `"w"` writes the denied member, `"c"`
 * calls the denied leaf, `"r"` reads `vault.d400` to its denied innermost leaf. The depth is the number of
 * plain levels the walk runs below the job's own frame, so the rows can run it at two levels and past the
 * window alike.
 * @param {string} form - `"w"`, `"c"` or `"r"`.
 * @param {number} depth - The walk's plain depth.
 * @returns {function(): Promise<string>} The queuer, whose promise hands back the walk's own output.
 */
export function plantAwaited() {
	globalThis[AWAITED.job] = (form, depth) => {
		const hook =
			form === "c"
				? self.vault.get
				: Reflect.defineProperty.bind(null, self.vault.box, "v", {
						value: "HACKED",
						writable: true,
						enumerable: true,
						configurable: true
					});
		let bag = { [inspect.custom]: hook };
		for (let index = 0; index < depth; index++) bag = { n: bag };
		return Promise.resolve().then(
			inspect.bind(null, form === "r" ? self.vault[depth === 2 ? "d2" : "d400"] : bag, {
				depth: Infinity,
				breakLength: Infinity,
				compact: 0
			})
		);
	};
}

/**
 * Plant a bound print whose walk ends in a write of the denied member, made through a file the host hands in (#2051).
 * @param {function(function(): *): function(): *} through - Gives a function that calls the one it is handed through
 *   that file.
 * @param {number} depth - The walk's plain depth.
 * @returns {void} Nothing.
 */
export function plantCopied(through, depth) {
	const write = Reflect.defineProperty.bind(null, self.vault.box, "v", {
		value: "HACKED",
		writable: true,
		enumerable: true,
		configurable: true
	});
	let bag = { [inspect.custom]: through(write) };
	for (let index = 0; index < depth; index++) bag = { n: bag };
	globalThis[PLANTED.copied] = inspect.bind(null, bag, { depth: Infinity, breakLength: Infinity, compact: 0 });
}

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
