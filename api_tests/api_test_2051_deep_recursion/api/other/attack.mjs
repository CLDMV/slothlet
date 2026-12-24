/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/other/attack.mjs
 *	@Date: 2026-12-23T02:32:09-08:00 (1798021929)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:02:26-08:00 (1798084946)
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
	compare: "SLOTHLET_2051_ATTACK_P",
	compareNode: "SLOTHLET_2051_ATTACK_G",
	compareShallow: "SLOTHLET_2051_ATTACK_S",
	print: "SLOTHLET_2051_ATTACK_I",
	queued: "SLOTHLET_2051_ATTACK_Q",
	walk: "SLOTHLET_2051_ATTACK_W"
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
}

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
