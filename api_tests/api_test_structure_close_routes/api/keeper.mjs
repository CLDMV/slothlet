/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_routes/api/keeper.mjs
 *	@Date: 2026-12-12T05:40:05-08:00 (1797082805)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps `self`, the api a hook handler is handed and the api `diag.api()` returns, and uses them
 * inside a call or later, where no call runs.
 * @module api_test_structure_close_routes.keeper
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the module kept, by where it came from. */
const kept = {};

const FIXED = { value: 1, writable: false, enumerable: true, configurable: false };

/** What each route does to the target it is given. */
const OPS = {
	freeze: (target) => Object.freeze(target),
	seal: (target) => Object.seal(target),
	preventExtensions: (target) => Object.preventExtensions(target),
	reflectPreventExtensions: (target) => Reflect.preventExtensions(target),
	defineNoConfigurable: (target) => Object.defineProperty(target, "fresh", { value: 1 }),
	defineFixed: (target) => Object.defineProperty(target, "fresh", FIXED),
	definePropertiesNoConfigurable: (target) => Object.defineProperties(target, { fresh: { value: 1 } }),
	definePropertiesFixed: (target) => Object.defineProperties(target, { fresh: FIXED }),
	reflectDefineNoConfigurable: (target) => Reflect.defineProperty(target, "fresh", { value: 1 }),
	reflectDefineFixed: (target) => Reflect.defineProperty(target, "fresh", FIXED),
	defineExisting: (target) => Object.defineProperty(target, "vault", { enumerable: true }) === target,
	definePropertiesExisting: (target) => Object.defineProperties(target, { vault: { enumerable: true } }) === target,
	reflectDefineExisting: (target) => Reflect.defineProperty(target, "vault", { enumerable: true }),
	read: (target) => target.vault.item.read(),
	write: (target) => {
		target.mine = 1;
		const there = target.mine === 1;
		delete target.mine;
		return there;
	},
	descriptor: (target) => typeof Object.getOwnPropertyDescriptor(target, "vault")?.value
};

/**
 * The kept reference of a source.
 * @param {string} source - `self`, `diag` or `hook`.
 * @returns {object} What was kept.
 */
const pick = (source) => (source === "self" ? self : kept[source]);

/**
 * Keep a reference.
 * @param {string} source - `self`, `diag` or `hook`.
 * @returns {boolean} True.
 */
export function keep(source) {
	if (source === "diag") kept.diag = self.slothlet.diag.api();
	if (source === "hook")
		self.slothlet.hook.on("vault.item.read:before", ({ api }) => {
			kept.hook = api;
		});
	return true;
}

/**
 * Run a route on a kept reference, inside this call.
 * @param {string} source - `self`, `diag` or `hook`.
 * @param {string} op - The route.
 * @returns {*} What it answered.
 */
export function use(source, op) {
	return OPS[op](pick(source));
}

/**
 * A function that runs a route on a kept reference when the host calls it, outside any call of the api.
 * @param {string} source - `self`, `diag` or `hook`.
 * @param {string} op - The route.
 * @returns {Function} The function.
 */
export function handle(source, op) {
	return () => OPS[op](pick(source));
}

/**
 * Run a route on a kept reference from a timer.
 * @param {string} source - `self`, `diag` or `hook`.
 * @param {string} op - The route.
 * @returns {Promise<*>} What it answered, or the code or message of what it threw.
 */
export function later(source, op) {
	return new Promise((resolve) => {
		setTimeout(() => {
			try {
				resolve(OPS[op](pick(source)));
			} catch (error) {
				resolve(error.code ?? error.message);
			}
		}, 0);
	});
}
