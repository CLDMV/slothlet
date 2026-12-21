/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/user2/user2.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second module the rows deny: it takes what the getters' module hands out and calls it, beside
 * `user`, so a refusal one caller was given is seen to hold for another, and it puts what it holds where another
 * module reaches it.
 * @module api_tests/api_test_unread_getter/user2/user2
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
 * Call what the caller hands over.
 * @param {Function} fn - The function.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const runFn = async (fn) => {
	try {
		return await fn();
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
