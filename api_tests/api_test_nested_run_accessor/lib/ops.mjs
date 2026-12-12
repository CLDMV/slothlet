/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_nested_run_accessor/lib/ops.mjs
 *	@Date: 2026-12-12T13:56:23-08:00 (1797112583)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:56:23-08:00 (1797112583)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The objects the rows write through and the steps they take, run on nodes and on plain objects alike: the plain
 * objects' answers are the expected ones.
 * @module api_test_nested_run_accessor.lib.ops
 */

/**
 * A class whose instances hold the same accessors as the plain objects.
 */
class Box {
	constructor() {
		this.heldV = 0;
		this.heldN = 0;
	}
	set v(value) {
		this.heldV = value;
	}
	get v() {
		return this.heldV;
	}
	get n() {
		return ++this.heldN;
	}
}

/**
 * The objects a module holds.
 * @returns {{o: object, g: object, inst: Box}} An object with a setter and a getter on `v`, an object whose getter `n` writes, and an
 *   instance of a class with both.
 */
export function make() {
	return {
		o: {
			heldV: 0,
			set v(value) {
				this.heldV = value;
			},
			get v() {
				return this.heldV;
			}
		},
		g: {
			heldN: 0,
			get n() {
				return ++this.heldN;
			}
		},
		inst: new Box()
	};
}

/**
 * Define the accessor `w` on an object, storing on its receiver.
 * @param {object} target - The object.
 * @returns {void}
 */
export function defineW(target) {
	Object.defineProperty(target, "w", {
		configurable: true,
		enumerable: true,
		get() {
			return this.heldW;
		},
		set(value) {
			this.heldW = value;
		}
	});
}

/**
 * What the objects hold, read without running a getter that writes.
 * @param {{o: object, g: object, inst: object}} nodes - The objects, or the nodes standing for them.
 * @returns {object} What each holds.
 */
export function snap(nodes) {
	return { o: [nodes.o.heldV, nodes.o.heldW, "w" in nodes.o], g: nodes.g.heldN, inst: [nodes.inst.heldV, nodes.inst.heldN] };
}

const setThenRead = (get) => {
	get().v = 1;
	return [get().v];
};
const compound = (get) => {
	get().v = 1;
	get().v += 2;
	return [get().v];
};
const writingGetter = (get) => [get().n, get().n, get().n];
const withReceiver = (get) => {
	const other = {};
	const done = Reflect.set(get(), "v", 5, other);
	return [done, other.heldV, get().v];
};

/**
 * The rows. `at` is the member of the module the steps work on, `get` answers it, read afresh each time; `outer` is the run that
 * defines `w` before the rest begin.
 * @type {Record<string, {at: string, outer?: boolean, steps: function(function(): object): Array<*>}>}
 */
export const KINDS = {
	"a setter and its getter": { at: "o", steps: setThenRead },
	"a compound assignment": { at: "o", steps: compound },
	"a getter that writes": { at: "g", steps: writingGetter },
	"a write with another receiver": { at: "o", steps: withReceiver },
	"an accessor defined in the outer run": {
		at: "o",
		outer: true,
		steps: (get) => {
			get().w = 1;
			get().w += 2;
			return [get().w];
		}
	},
	"an accessor defined in the inner run": {
		at: "o",
		steps: (get) => {
			defineW(get());
			get().w = 1;
			get().w += 2;
			return [get().w];
		}
	},
	"a class instance's setter and getter": { at: "inst", steps: setThenRead },
	"a class instance's compound assignment": { at: "inst", steps: compound },
	"a class instance's getter that writes": { at: "inst", steps: writingGetter }
};
