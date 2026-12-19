/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/act.mjs
 *	@Date: 2026-12-14T05:32:50-08:00 (1797255170)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:13-08:00 (1797258253)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes a member of an object as this module, in the flow it is called in, and reads back what the write
 * left.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/act
 */

import { self } from "@cldmv/slothlet/runtime";
import { accessor } from "../lib/proxy-accessor.mjs";

const FULL = { writable: true, enumerable: true, configurable: true };

/** The prototype a run gives the node: the write must reach its setter with the node as the receiver, shadowing the
 * accessor the class holds at the same key. */
const GIVEN = {
	get sx() {
		return this.viaGiven;
	},
	set sx(value) {
		this.viaGiven = value;
	}
};

/** What each member's write leaves behind, when it is not the holder's `store`. */
const READ_BACK = { d: "d", px: "pstore", viaGiven: "viaGiven" };

const ROUTES = {
	assign: (holder, member) => {
		holder[member] = 5;
	},
	reflect: (holder, member) => {
		if (!Reflect.set(holder, member, 5)) throw new Error("refused");
	},
	define: (holder, member) => {
		Object.defineProperty(holder, member, { value: 5, ...FULL });
	},
	defineData: (holder, member) => {
		Object.defineProperty(holder, member, { value: 1, ...FULL });
	},
	delete: (holder, member) => {
		if (!delete holder[member]) throw new Error("refused");
	},
	read: (holder, member) => holder[member],
	// The getter that answers the instance itself answers the same object, as plain JavaScript does.
	same: (holder, member) => {
		if (holder[member] !== holder) throw new Error("not the same");
	},
	// A write through the object the getter answered lands on the instance.
	writeThrough: (holder, member) => {
		holder[member].store = 9;
	},
	// Setups, not writes: the prototype the run gives the node, and a trap-less Proxy put on the instance's chain.
	given: (holder) => {
		Object.setPrototypeOf(holder, GIVEN);
	},
	proxy: (holder) => {
		Object.setPrototypeOf(holder, new Proxy(accessor, {}));
	}
};

const at = (path) => path.reduce((holder, key) => holder[key], self);

/**
 * Write a member of an object reached through `self`, and read back what it holds.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - The member written, or prepared.
 * @param {string} route - The write or setup to run.
 * @param {string} [readBack] - The member read afterwards, when it is not the one the write leaves (`store`, or the
 *   member's own key in `READ_BACK`).
 * @returns {string} JSON of the error code (or "ok") and the watched value afterwards ("unreadable" when reading it is
 *   refused).
 */
export function act(path, member, route, readBack) {
	let code = "ok";
	try {
		ROUTES[route](at(path), member);
	} catch (error) {
		code = error?.code ?? error?.message;
	}
	let after;
	try {
		after = at(path)[readBack ?? READ_BACK[member] ?? "store"];
	} catch {
		after = "unreadable";
	}
	return JSON.stringify({ code, after });
}

/**
 * The same, in a run this module opens itself — nested, when the caller already runs in one.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - The member written, or prepared.
 * @param {string} route - The write or setup to run.
 * @returns {Promise<string>} What `act` answers inside the run.
 */
export async function inRun(path, member, route) {
	return self.slothlet.context.run.self({}, () => act(path, member, route));
}

/**
 * Run a sequence of writes in one run this module opens itself — nested, when the caller already runs in one.
 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps, handed one writer.
 * @returns {Promise<*>} What the steps answered.
 */
export async function inRunFlow(fn) {
	return self.slothlet.context.run.self({}, () => fn((...args) => act(...args)));
}
