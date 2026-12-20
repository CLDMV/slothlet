/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/gatedwalk/gatedwalk.mjs
 *	@Date: 2026-12-19T22:29:02-08:00 (1797748142)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:31:28-08:00 (1797766288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the add's own walk loads: its top level awaits the test gate, so an add whose mount path
 * reaches it pauses inside its own walk — with the walk window open — until the test lets it go. Its
 * export also holds, under the plain `deep` container, the members the refused-add rows mount through:
 * `l4`, a Proxy whose trap calls the denied module for the member the walk reads (`mod`), `p`, a Proxy
 * whose trap calls it for the leaf members the walk reads while the test has armed it, and `l6`, whose
 * trap makes the call from deeper than the frame capture reads. All run the module's own code from the
 * read the walk makes, the way the #1705 repro's traps do.
 * @module api_test_1705_lazy_add_refusal/gatedwalk
 */
import { self } from "@cldmv/slothlet/runtime";

// The test's signal that this module's top level has begun and is paused here: the test waits for it
// instead of counting engine turns to know the add is suspended inside its own walk (#1724 r3).
globalThis.__lazyAddRefusalGateStarted?.();

await globalThis.__lazyAddRefusalGate;

/**
 * Calls the denied module from `depth` frames below the caller, so the stack the walk's collection reads
 * is deeper than the frame budget captures (#1724).
 * @param {object} runtime - The module's runtime, read through `self`.
 * @param {number} depth - How many more frames to open before the call.
 * @returns {Promise<string>} What the denied call answers, or its refusal.
 */
function deepCall(runtime, depth) {
	return depth <= 0 ? runtime.secret.peek() : deepCall(runtime, depth - 1);
}

/**
 * The prior value the rows that replace `p.mod` put back: held here so a row can hold its identity
 * without reading the member through the Proxy's trap.
 * @type {object}
 */
export const heldPrior = { v: 1 };

/**
 * Whether `value` is the module's own prior value, answered from the module's own code, so a row can
 * check the identity of what a refused add put back without reading the member through the Proxy's trap.
 * @param {*} value - The value to compare.
 * @returns {boolean} Whether it is the module's `heldPrior`.
 */
export function heldIs(value) {
	return value === heldPrior;
}

export default {
	/**
	 * A plain container holding the Proxies: the walk reads them off a plain member, the shape the walk's
	 * own refusal reaches the add through (a Proxy read straight off the module's wrapper is answered by
	 * the membrane's own proxy-member path, which no refusal of the walk's is meant to escape).
	 */
	deep: {
		/**
		 * A Proxy whose trap calls the denied module for the member a mount under it descends to (`mod`),
		 * when the test has armed it, so the add's own walk runs the module's cross-module call.
		 */
		l4: new Proxy(
			{ a: 1 },
			{
				/**
				 * Calls the secret module for the read the walk makes of `mod`.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod" && globalThis.__walkTriggerArmed) void self.secret.peek();
					return target[key];
				}
			}
		),
		/**
		 * A Proxy whose trap calls the denied module for the leaf members the walk reads (`mod` for a
		 * mount at `p.mod`, `fresh1` for a mount descending through `p` to a new leaf), when the test has
		 * armed it — the walk's own reads, not the framework's internal ones.
		 */
		p: new Proxy(
			{ mod: heldPrior },
			{
				/**
				 * Calls the secret module for the read the walk makes, while armed.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if ((key === "mod" || key === "fresh1") && globalThis.__walkTriggerArmed) void self.secret.peek();
					return target[key];
				}
			}
		),
		/**
		 * A Proxy whose trap calls the denied module for the member a mount under it descends to (`mod`),
		 * from deeper than the frame budget's capture: the call is made `deepCall`'s frames below the read
		 * the walk made, so the capture the collection decides on is cut before the walk's own frames are
		 * reached, and the call is collected because the cut says so, not because a frame was seen (#1724).
		 */
		l6: new Proxy(
			{ a: 1 },
			{
				/**
				 * Calls the secret module for the read the walk makes of `mod`, from beyond the frame budget.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod" && globalThis.__walkTriggerArmed) void deepCall(self, 120);
					return target[key];
				}
			}
		)
	},
	/**
	 * Stores the node at `target` at `key` on the node at `at`, read through `self`, from the module's
	 * own code — the alias the alias row mounts through.
	 * @param {string} at - Dotted api path of the node to store on.
	 * @param {string} key - Member name to store under.
	 * @param {string} target - Dotted api path of the node to store.
	 * @returns {void}
	 */
	storeAlias(at, key, target) {
		const read = (apiPath) => apiPath.split(".").reduce((value, part) => value[part], self);
		read(at)[key] = read(target);
	}
};
