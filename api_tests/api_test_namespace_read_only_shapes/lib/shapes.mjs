/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only_shapes/lib/shapes.mjs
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
 * @fileoverview What a reader gets from the namespace, read the same way from a test and from a module: everything under
 * `slothlet.diag` (host code only), what a value the host passes on gives, the `constructor` chain of a namespace
 * function, and an inheritor's assignment past `slothlet.env`.
 * @module api_tests/api_test_namespace_read_only_shapes/lib/shapes
 */

import util from "node:util";

/**
 * Run `act`, giving what it returns, or `{ threw }` with the error's code (or name).
 * @param {function(): *} act - The step.
 * @returns {*} Its answer.
 */
function attempt(act) {
	try {
		return act();
	} catch (error) {
		return { threw: error?.code ?? error?.name };
	}
}

/**
 * Every read, call and listing of `slothlet.diag` through a namespace object as the reader holds it.
 * @param {object} ns - `api.slothlet`, `self.slothlet` or a run view's `slothlet`.
 * @param {object|null} reference - The host's reference, to compare with what `diag.reference` gives; null for module code.
 * @returns {object} The answers.
 */
export function diagFromNamespace(ns, reference = null) {
	let forIn = false;
	for (const key in ns) if (key === "diag") forIn = true;
	return {
		read: attempt(() => typeof ns.diag),
		reference: attempt(() => ns.diag.reference === reference),
		context: attempt(() => typeof ns.diag.context),
		inspect: attempt(() => typeof ns.diag.inspect()),
		describe: attempt(() => Array.isArray(ns.diag.describe())),
		api: attempt(() => typeof ns.diag.api()),
		owner: attempt(() => typeof ns.diag.owner.get),
		caches: attempt(() => Array.isArray(ns.diag.caches.ids())),
		keys: Object.keys(ns).includes("diag"),
		ownKeys: Reflect.ownKeys(ns).includes("diag"),
		names: Object.getOwnPropertyNames(ns).includes("diag"),
		spread: Object.hasOwn({ ...ns }, "diag"),
		entries: Object.entries(ns).some(([key]) => key === "diag"),
		forIn,
		descriptors: Object.hasOwn(Object.getOwnPropertyDescriptors(ns), "diag"),
		has: "diag" in ns,
		hasOwn: Object.hasOwn(ns, "diag"),
		described: Object.getOwnPropertyDescriptor(ns, "diag") !== undefined,
		shown: /\bdiag:/u.test(util.inspect(ns, { depth: 0 }))
	};
}

/**
 * Every use of values the host took from the namespace and passed on: `api.slothlet`, `api.slothlet.diag`, a function
 * and a nested object under it, and the host's own `diag.reference` / `diag.context`.
 * @param {object} values - `{ slothlet, diag, inspect, owner, ownerGet, ref, ctx }`.
 * @returns {object} The answers.
 */
export function passedUses(values) {
	return {
		slothletDiag: attempt(() => typeof values.slothlet.diag),
		slothletKeys: Object.keys(values.slothlet).includes("diag"),
		diagRead: attempt(() => typeof values.diag.reference),
		diagKeys: attempt(() => Object.keys(values.diag).includes("reference")),
		diagHas: attempt(() => "reference" in values.diag),
		diagDescribed: attempt(() => typeof Object.getOwnPropertyDescriptor(values.diag, "reference")),
		diagPrototype: attempt(() => Object.getPrototypeOf(values.diag) === Object.prototype),
		diagExtensible: attempt(() => Object.isExtensible(values.diag)),
		diagWrite: attempt(() => {
			values.diag.extra = 1;
			return true;
		}),
		diagDelete: attempt(() => delete values.diag.reference),
		diagShown: attempt(() => typeof util.inspect(values.diag)),
		inspectCall: attempt(() => typeof values.inspect()),
		inspectApply: attempt(() => typeof Reflect.apply(values.inspect, null, [])),
		inspectName: attempt(() => values.inspect.name),
		ownerRead: attempt(() => typeof values.owner.get),
		ownerGetCall: attempt(() => typeof values.ownerGet("reader")),
		refRead: attempt(() => values.ref.x),
		refNested: attempt(() => values.ref.inner.a),
		refWrite: attempt(() => {
			values.ref.inner.a = 5;
			return values.ref.inner.a;
		}),
		refKeys: attempt(() => Object.keys(values.ref)),
		ctxRead: attempt(() => values.ctx.c)
	};
}

/**
 * The `constructor` chain of a namespace function and of its own `prototype`.
 * @param {object} ns - A namespace object as the reader holds it.
 * @returns {object} The answers.
 */
export function constructorChain(ns) {
	return {
		fn: attempt(() => ns.sanitize.constructor === Function),
		fnChain: attempt(() => ns.sanitize.constructor.constructor === Function),
		object: attempt(() => ns.context.constructor === Object),
		objectChain: attempt(() => ns.context.constructor.constructor === Function),
		prototypeChain: attempt(() => ns.sanitize.prototype.constructor.constructor === Function),
		prototypeWrite: attempt(() => {
			ns.sanitize.prototype.planted = 1;
			return true;
		})
	};
}

/**
 * An inheritor of `slothlet.env`: a variable it holds is read-only, a name it doesn't hold lands on the inheritor.
 * @param {object} env - `slothlet.env` as the reader holds it.
 * @param {string} held - A variable it holds.
 * @returns {object} The answers.
 */
export function inheritsEnv(env, held) {
	return {
		held: attempt(() => {
			const inheritor = Object.create(env);
			inheritor[held] = "x";
			return Object.hasOwn(inheritor, held);
		}),
		absent: attempt(() => {
			const inheritor = Object.create(env);
			inheritor.SLOTHLET_ABSENT_VARIABLE = "x";
			return Object.hasOwn(inheritor, "SLOTHLET_ABSENT_VARIABLE");
		})
	};
}
