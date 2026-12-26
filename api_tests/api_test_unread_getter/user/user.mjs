/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/user/user.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:57:42-08:00 (1797814662)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows deny: it takes what the getters' module hands out, calls it, reads the members,
 * passes functions on, and puts what it holds where another module reaches it.
 * @module api_tests/api_test_unread_getter/user/user
 */

import { self } from "@cldmv/slothlet/runtime";
import { state } from "../lib/state.mjs";

/** The key on the global object a stashed function is kept under. */
const HELD = Symbol.for("slothlet.test.unreadGetterHeld");

/** What the module was handed, by a label the rows give. */
const kept = new Map();

/**
 * Take what a mount hands out and keep the function inside it.
 * @param {string} label - The label to keep it under.
 * @param {string} mount - The module.
 * @param {string} kind - The member of the module that hands it out.
 * @returns {Promise<boolean>} True once kept.
 */
export const take = async (label, mount, kind) => {
	kept.set(label, self[mount][kind]());
	return true;
};

/**
 * Call a kept function.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const call = async (label) => {
	try {
		return await kept.get(label)();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Call a kept function and report the message of what it threw, or what it answered.
 * @param {string} label - Its label.
 * @returns {Promise<string>} The message, or the answer.
 */
export const message = async (label) => {
	try {
		return await kept.get(label)();
	} catch (error) {
		return error?.message ?? String(error);
	}
};

/**
 * Call a kept function and report the hint of what it threw, or what it answered.
 * @param {string} label - Its label.
 * @returns {Promise<string>} The hint, or the answer.
 */
export const hint = async (label) => {
	try {
		return await kept.get(label)();
	} catch (error) {
		return error?.hint ?? String(error);
	}
};

/**
 * Read a member of a mount, without calling it.
 * @param {string} mount - The module.
 * @param {string} key - The member.
 * @returns {string} `read`, or the code of what the read threw.
 */
export const read = (mount, key) => {
	try {
		void self[mount][key];
		return "read";
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Read a member of a mount by its path, without calling any getter on the way but the path's own.
 * @param {string} mount - The module.
 * @param {string} path - The member's path below the mount, dot-separated.
 * @returns {string} `read`, or the code of what the read threw.
 */
export const readPath = (mount, path) => {
	try {
		let at = self[mount];
		for (const segment of path.split(".")) at = at[segment];
		return "read";
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Pass a kept function on to `who`, which calls it.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What the call answered, or the code of what it threw.
 */
export const passOn = async (label) => {
	try {
		return await self.who.run(kept.get(label));
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Pass a kept function on to `who` inside an object, which calls it there.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What the call answered, or the code of what it threw.
 */
export const passNested = async (label) => {
	try {
		return await self.who.runNested({ cb: kept.get(label) });
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Pass a kept function on to `user2`, which calls what it is handed.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What the call answered, or the code of what it threw.
 */
export const passToUser2 = async (label) => {
	try {
		return await self.user2.runFn(kept.get(label));
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Put a kept function on the global object, under the key the rows read it back from.
 * @param {string} label - Its label.
 * @returns {Promise<boolean>} True once put there.
 */
export const stash = async (label) => {
	globalThis[HELD] = kept.get(label);
	return true;
};

/**
 * Put a kept function in the record the fixture's modules share.
 * @param {string} label - Its label.
 * @returns {Promise<boolean>} True once put there.
 */
export const share = async (label) => {
	state.stashed = kept.get(label);
	return true;
};

/**
 * Call the function the global object holds under the rows' key.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const callStashed = async () => {
	try {
		return await globalThis[HELD]();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Call the function the fixture's shared record holds.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const callShared = async () => {
	try {
		return await state.stashed();
	} catch (error) {
		return error?.code ?? String(error);
	}
};
