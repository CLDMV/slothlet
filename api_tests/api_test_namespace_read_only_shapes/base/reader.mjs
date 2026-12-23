/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only_shapes/base/reader.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module side of the shapes suite: the same reads through `self.slothlet`, through the module's own
 * run view, and through values the host passes it.
 * @module api_tests/api_test_namespace_read_only_shapes/base/reader
 */

import { self } from "@cldmv/slothlet/runtime";
import { constructorChain, diagFromNamespace, inheritsEnv, passedUses } from "../lib/shapes.mjs";

/**
 * Every read and listing of `slothlet.diag` through `self.slothlet`.
 * @returns {object} The answers.
 */
export function own() {
	return diagFromNamespace(self.slothlet);
}

/**
 * The same through the view of a run this module opens.
 * @returns {Promise<object>} The answers.
 */
export function inOwnRunSelf() {
	return self.slothlet.context.run.self({ q: 1 }, (view) => diagFromNamespace(view.slothlet));
}

/**
 * The same through `self.slothlet`, inside a run this module opens.
 * @returns {Promise<object>} The answers.
 */
export function inOwnRun() {
	return self.slothlet.context.run({ q: 1 }, () => diagFromNamespace(self.slothlet));
}

/**
 * Every use of values the host passes.
 * @param {object} values - See `passedUses`.
 * @returns {object} The answers.
 */
export function passed(values) {
	return passedUses(values);
}

/**
 * Values the host passes, kept for {@link later}.
 * @type {object|null}
 */
let kept = null;

/**
 * Keep values the host passes.
 * @param {object} values - See `passedUses`.
 * @returns {void}
 */
export function keep(values) {
	kept = values;
}

/**
 * Use the kept values from a timer, after the call that passed them has returned.
 * @returns {Promise<object>} The answers.
 */
export function later() {
	return new Promise((resolve) => setTimeout(() => resolve(passedUses(kept)), 1));
}

/**
 * Change `slothlet.diag` itself: assign, delete and define.
 * @returns {object} What each gave.
 */
export function change() {
	const attempt = (act) => {
		try {
			return act();
		} catch (error) {
			return { threw: error?.code ?? error?.name };
		}
	};
	return {
		assign: attempt(() => {
			self.slothlet.diag = 1;
			return true;
		}),
		remove: attempt(() => delete self.slothlet.diag),
		define: attempt(() => Object.defineProperty(self.slothlet, "diag", { value: 1 }) !== null)
	};
}

/**
 * The `constructor` chain of a namespace function, through `self.slothlet` and through the module's own run view.
 * @returns {Promise<object>} The answers.
 */
export async function chain() {
	return {
		self: constructorChain(self.slothlet),
		runSelf: await self.slothlet.context.run.self({}, (view) => constructorChain(view.slothlet))
	};
}

/**
 * An inheritor of `slothlet.env`.
 * @param {string} held - A variable it holds.
 * @returns {object} The answers.
 */
export function inherit(held) {
	return inheritsEnv(self.slothlet.env, held);
}

/**
 * Reads of `slothlet.diag` the module makes through functions the host lent it: the function's file is nearest, the read is
 * the module's.
 * @param {object} lent - The host's helpers and values: `get(object, path)`, `call(fn)`, `clone(object)`, and `inspect`, the host's `diag.inspect`.
 * @returns {Promise<object>} What each gave.
 */
export async function lentUses(lent) {
	const attempt = (act) => {
		try {
			return act();
		} catch (error) {
			return { threw: error?.code ?? error?.name };
		}
	};
	return {
		get: attempt(() => typeof lent.get(self, "slothlet.diag.inspect")),
		clone: attempt(() => typeof lent.clone(self.slothlet).diag),
		bound: attempt(() => typeof lent.call(Reflect.get.bind(null, self.slothlet, "diag"))),
		inspect: attempt(() => typeof lent.call(lent.inspect)),
		job: await Promise.resolve(lent.inspect)
			.then(lent.call)
			.then(
				(value) => typeof value,
				(error) => ({ threw: error?.code ?? error?.name })
			)
	};
}

/**
 * A function the host runs later, outside any call of the module's, that makes the same reads.
 * @param {object} lent - See {@link lentUses}, with `slothlet`, the host's namespace object.
 * @returns {Function} The function.
 */
export function readerFor(lent) {
	const attempt = (act) => {
		try {
			return act();
		} catch (error) {
			return { threw: error?.code ?? error?.name };
		}
	};
	const deep = (left, act) => (left ? deep(left - 1, act) : act());
	return () => ({
		own: attempt(() => typeof lent.slothlet.diag),
		get: attempt(() => typeof lent.get(lent.slothlet, "diag.inspect")),
		inspect: attempt(() => typeof lent.call(lent.inspect)),
		deep: attempt(() => typeof deep(100, () => lent.call(lent.inspect)))
	});
}

/**
 * Call a function of the host's that is on the api, and one it passes.
 * @param {Function} callback - The host's function.
 * @returns {object} What each returned.
 */
export function callHost(callback) {
	return { onApi: self.host.state(), callback: callback() };
}
