/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/b.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const OPS = {
	read: () => self.v.read(),
	value: () => self.v.secret,
	write: () => {
		self.made = 1;
		return "wrote";
	},
	who: () => self.v.who(),
	rule: () => {
		self.slothlet.permissions.rules.add({ caller: "zz.**", target: "zz.**", effect: "allow" });
		return "added";
	},
	add: () =>
		self.slothlet.api.add("late", { one: () => 1 }).then(
			() => "added",
			(error) => error.code
		)
};
const ROUTES = {
	direct: (run) => run(),
	afterAwait: async (run) => {
		await null;
		run();
	},
	afterTwo: async (run) => {
		await null;
		await null;
		run();
	},
	afterTimeout: async (run) => {
		await null;
		setTimeout(run, 0);
	},
	microtask: (run) => queueMicrotask(run),
	timeout: (run) => setTimeout(run, 0),
	nextTick: (run) => process.nextTick(run)
};

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {{then: function}} A thenable answering what `op` gives, or its refusal's code.
 */
export function give(op, route) {
	return {
		then(resolve) {
			ROUTES[route](() => {
				try {
					resolve(OPS[op]());
				} catch (error) {
					resolve(error.code);
				}
			});
		}
	};
}

/**
 * Leave a thenable where no call returned it.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function leave(op, route) {
	globalThis.awaiterLeft = give(op, route);
}

/** A thenable with a private field and methods of its own. */
class Made {
	#secret = "private";

	count = 1;

	/** @returns {string} The private field. */
	secret() {
		return this.#secret;
	}

	/** @returns {Made} Itself. */
	chain() {
		return this;
	}

	/**
	 * @param {function(number): void} resolve - Told the count.
	 * @returns {void}
	 */
	then(resolve) {
		resolve(this.#secret && this.count);
	}
}

let last = null;

/** @returns {Made} A new one, kept by this module. */
export function made() {
	last = new Made();
	return last;
}

/**
 * @param {object} value - A value.
 * @returns {boolean} Whether it is an instance of the class.
 */
export function isMade(value) {
	return value instanceof Made;
}

/** @returns {number} The count of the one this module keeps. */
export function madeCount() {
	return last.count;
}

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {{then: function}} The same thenable, frozen.
 */
export function frozen(op, route) {
	return Object.freeze(give(op, route));
}
