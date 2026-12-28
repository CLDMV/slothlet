/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable/api/data/data.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:31:07-08:00 (1798083067)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose code changes what it exports through its own variables: a member, an object swapped
 * for a new one, an object added, and the objects inside arrays, a `Map` and a class instance (#2287).
 * @module api_tests/api_test_2287_own_variable/api/data/data
 */

import { EventEmitter } from "node:events";
import { self } from "@cldmv/slothlet/runtime";
import { G, swapRep } from "../../lib/state.mjs";

export class Box {
	constructor(size) {
		this.size = size;
	}
	inner = { a: 1 };
}

/** A class with a `#private` field, whose method changes a public member. */
export class Counter {
	#n = 0;
	size = 1;
	inc() {
		this.#n++;
		this.size = 9;
		return this.#n;
	}
}
export const counter = new Counter();

export const acc = {
	count: 1,
	nested: 1,
	rep: { a: 1 },
	inner: { deep: { obj: { a: 1 } } },
	arr: [1],
	m: new Map([["k", 1]]),
	box: new Box(1),
	big: { a: { b: { c: 1 } } }
};
G.acc = acc;
export const list = [{ a: 1 }];
export const map = new Map([["o", { x: 1 }]]);
export const box = new Box(1);

/** An object whose setter and getter change what the file exports through its own variable. */
export const knob = {
	set lvl(value) {
		acc.count = value;
	},
	get hit() {
		acc.count = 5;
		return 5;
	}
};

/** A listener of the module on an emitter the test holds, changing the count through the module's own variable. */
G.bus = new EventEmitter();
G.bus.on("poke", () => {
	acc.count = 7;
});

const CHANGES = {
	count: () => {
		acc.count = 9;
	},
	nine: () => {
		acc.count = 9;
		list[0].a = 9;
		box.size = 9;
	},
	nested: () => {
		acc.nested = 7;
	},
	rep: () => {
		acc.rep = { a: 9 };
	},
	rep7: () => {
		acc.rep.a = 7;
	},
	repSwap7: () => {
		acc.rep = { a: 7 };
	},
	add: () => {
		acc.nw = { a: 9 };
	},
	add7: () => {
		acc.nw.a = 7;
	},
	deep: () => {
		acc.inner.deep.obj = { a: 9 };
	},
	deep7: () => {
		acc.inner.deep.obj.a = 7;
	},
	big: () => {
		acc.big = { a: { b: { c: 9 } } };
	},
	big7: () => {
		acc.big.a.b.c = 7;
	},
	el: () => {
		list[0] = { a: 9 };
	},
	el7: () => {
		list[0].a = 7;
	},
	arr: () => {
		acc.arr = [9];
	},
	arr7: () => {
		acc.arr.push(7);
	},
	m: () => {
		acc.m = new Map([["k", 9]]);
	},
	m7: () => {
		acc.m.set("k", 7);
	},
	entry: () => {
		map.set("o", { x: 9 });
	},
	entry7: () => {
		map.get("o").x = 7;
	},
	inst: () => {
		acc.box = new Box(9);
	},
	inst7: () => {
		acc.box.size = 7;
	},
	im: () => {
		box.inner = { a: 9 };
	},
	im7: () => {
		box.inner.a = 7;
	},
	helper: () => swapRep(acc)
};

/**
 * Change nothing; an outside call into the file.
 * @returns {number} Zero.
 */
export function noop() {
	return 0;
}

/**
 * Hand out a function that changes the count through the module's own variable when it is called later.
 * @returns {function(): number} The function.
 */
export function bump() {
	return () => {
		acc.count = 7;
		return 0;
	};
}

/**
 * Make a change through the module's own variables.
 * @param {string} key - The change.
 * @returns {number} Zero.
 */
export function ch(key) {
	CHANGES[key]();
	return 0;
}

/**
 * Make a change and hand back the member the caller reads.
 * @param {string} key - The change.
 * @returns {number} The count after the change.
 */
export function give(key) {
	CHANGES[key]();
	return acc.count;
}

/**
 * Make the change after the test lets the call go on.
 * @param {string} key - The change.
 * @returns {Promise<number>} Zero.
 */
export async function later(key) {
	G.entered?.();
	await G.gate;
	CHANGES[key]();
	return 0;
}

/**
 * Make the change from a timer, and tell the test when it has run.
 * @param {string} key - The change.
 * @returns {number} Zero.
 */
export function timer(key) {
	setTimeout(() => {
		CHANGES[key]();
		G.fired();
	}, 0);
	return 0;
}

/**
 * Change the count through `self`, which keeps the change in the run.
 * @returns {number} Zero.
 */
export function write() {
	self.data.acc.count = 9;
	return 0;
}

/**
 * Read the count through this module's own `self`.
 * @returns {number} The count.
 */
export function mine() {
	return self.data.acc.count;
}
