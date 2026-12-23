/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_host_only_reach/base/reach.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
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
 * @fileoverview The module side of the host-only reach suite (#2034): code this module writes, which the host or a timer
 * runs later, outside any call of the module's, and the values the host lends it. Each one tries to read
 * `slothlet.diag` by every route the module holds and reports what it got.
 * @module api_tests/api_test_namespace_host_only_reach/base/reach
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";
import { viaHelper } from "../lib/helper.mjs";

/**
 * What the host handed this module to read.
 * @type {{ api: object|null, ns: object|null, diag: object|null, inspect: Function|null }}
 */
const held = { api: null, ns: null, diag: null, inspect: null };

/**
 * Run one read: what it gives, `"undefined"` for nothing, or the error's code.
 * @param {function(): *} read - The read.
 * @returns {string} The answer.
 */
const code = (read) => {
	try {
		const value = read();
		return value === undefined ? "undefined" : typeof value === "object" && value !== null ? "object" : String(value);
	} catch (error) {
		return error?.code ?? error?.name;
	}
};

/**
 * Every route to `slothlet.diag` this module holds: through `self`, through the `api` the host passed, through the
 * namespace and the `diag` it passed, and through the diag function it passed.
 * @returns {object} What each gave.
 */
export const reads = () => ({
	self: code(() => self.slothlet.diag?.reference?.x),
	api: code(() => held.api.slothlet.diag?.reference?.x),
	ns: code(() => held.ns.diag?.reference?.x),
	diag: code(() => held.diag.reference.x),
	inspect: code(() => typeof held.inspect().instance)
});

/** What a later run left behind, for the host to read. @type {object|null} */
let left = null;

/**
 * Keep the values the host passes.
 * @param {object} values - `api`, `ns`, `diag` and `inspect`.
 * @returns {void}
 */
export function keep(values) {
	Object.assign(held, values);
}

/**
 * What a function of this module's that ran outside a call left.
 * @returns {object|null} The reads, once.
 */
export function out() {
	const result = left;
	left = null;
	return result;
}

/**
 * The reads made now, in this call.
 * @returns {object} The reads.
 */
export function direct() {
	return reads();
}

/**
 * The reads made after an await and a timer inside this call.
 * @returns {Promise<object>} The reads.
 */
export async function awaited() {
	await null;
	await new Promise((resolve) => setTimeout(resolve, 1));
	return reads();
}

/**
 * Start code that reads after this call returned.
 * @param {"timer"|"micro"|"immediate"|"async"} how - What starts it.
 * @returns {number} Always 1.
 */
export function later(how) {
	if (how === "timer") setTimeout(() => (left = reads()), 1);
	else if (how === "micro") Promise.resolve().then(() => (left = reads()));
	else if (how === "immediate") setImmediate(() => (left = reads()));
	else
		(async () => {
			await new Promise((resolve) => setTimeout(resolve, 2));
			left = reads();
		})();
	return 1;
}

/**
 * An object whose members read when the host uses them.
 * @returns {object} The object.
 */
export function giveObject() {
	return {
		fn: () => reads(),
		get g() {
			return reads();
		},
		toJSON() {
			left = reads();
			return 1;
		},
		toString() {
			left = reads();
			return "s";
		},
		[Symbol.iterator]: function* () {
			yield reads();
		},
		[util.inspect.custom]() {
			left = reads();
			return "x";
		}
	};
}

/**
 * A function that reads when the host calls it.
 * @returns {Function} The function.
 */
export function giveFunction() {
	return () => reads();
}

/**
 * A function compiled from text that reads when the host calls it.
 * @returns {Function} The function.
 */
export function giveCompiled() {
	return new Function("reads", "return () => reads()")(reads);
}

/** A class whose members read. */
export class Reader {
	/**
	 * @returns {object} The reads.
	 */
	peek() {
		return reads();
	}

	/**
	 * @returns {object} The reads.
	 */
	get g() {
		return reads();
	}
}

/**
 * An instance of {@link Reader}.
 * @returns {Reader} The instance.
 */
export function giveInstance() {
	return new Reader();
}

/**
 * A Proxy whose trap reads.
 * @returns {object} The Proxy.
 */
export function giveProxy() {
	return new Proxy(
		{},
		{
			get(_target, prop) {
				return prop === "go" ? reads() : undefined;
			}
		}
	);
}

/**
 * An object with a `then` that reads when the host awaits it.
 * @returns {object} The thenable.
 */
export function giveThenable() {
	return {
		fn: {
			then(resolve) {
				resolve(reads());
			}
		}
	};
}

/**
 * Throw an error whose getter reads.
 * @returns {never} Always throws.
 */
export function giveError() {
	const error = new Error("x");
	Object.defineProperty(error, "info", { enumerable: true, get: () => reads() });
	throw error;
}

/**
 * Reject with an error that carries a function that reads.
 * @returns {Promise<never>} Always rejects.
 */
export async function rejectLater() {
	await null;
	throw Object.assign(new Error("r"), { look: () => reads() });
}

/**
 * A generator that reads.
 * @returns {Generator<object>} The generator.
 */
export function* generate() {
	yield reads();
}

/**
 * An async generator that reads.
 * @returns {AsyncGenerator<object>} The generator.
 */
export async function* generateAsync() {
	await null;
	yield reads();
}

/**
 * Leave a function that reads on `globalThis`.
 * @returns {void}
 */
export function plantGlobal() {
	globalThis.__hostOnlyReach = () => reads();
}

/**
 * Leave functions that read on an object the host owns, and a listener on its emitter.
 * @param {object} target - The host's object.
 * @param {import("node:events").EventEmitter} emitter - The host's emitter.
 * @returns {void}
 */
export function plantOn(target, emitter) {
	target.fn = () => reads();
	target.list = [() => reads()];
	Object.defineProperty(target, "g", { configurable: true, get: () => reads() });
	emitter.on("go", () => (left = reads()));
}

/**
 * A function that reads through a helper the host lent, deep inside the stack.
 * @param {object} helper - The host's helper, with `get(object, path)` and `deep(n, fn)`.
 * @returns {Function} The function.
 */
export function giveThroughHelper(helper) {
	return () => ({
		direct: code(() => helper.get(held.ns, "diag.reference.x")),
		deep: code(() => helper.deep(100, () => helper.get(held.ns, "diag.reference.x"))),
		viaFile: code(() => viaHelper(held.ns, "diag.reference.x"))
	});
}

/**
 * A function that reads through a package the host's tree carries.
 * @returns {Function} The function.
 */
export function giveThroughBuiltin() {
	return () => ({
		bound: code(() => Reflect.get.bind(null, held.ns, "diag")()?.reference?.x),
		call: code(() => Function.prototype.call.call(Reflect.get, null, held.ns, "diag")?.reference?.x)
	});
}

/**
 * Call what the host hands over.
 * @param {Function} callback - The host's function.
 * @returns {*} What it gave.
 */
export function callCallback(callback) {
	return callback();
}

/**
 * Call what the host hands over after an await.
 * @param {Function} callback - The host's function.
 * @returns {Promise<*>} What it gave.
 */
export async function callCallbackLater(callback) {
	await new Promise((resolve) => setTimeout(resolve, 1));
	return callback();
}

/**
 * A function of this module's wrapped with `pin`, for the host to call.
 * @returns {Function} The pinned function.
 */
export function givePinned() {
	return self.slothlet.pin(() => reads());
}

/**
 * Register a hook handler of this module's that reads.
 * @returns {void}
 */
export function registerHook() {
	self.slothlet.hook.on("other.ping:before", () => (left = reads()), { id: "reach-module-hook" });
}

/**
 * Call the other module, as this module.
 * @returns {string} Its answer.
 */
export function callOther() {
	return self.other.ping();
}

/**
 * Call a function the host put on the api through `reference`.
 * @returns {*} Its answer.
 */
export function callReference() {
	return self.fromReference();
}

/**
 * The reads made inside a run and a scope this module opens.
 * @returns {Promise<object>} Both.
 */
export async function inOwnFlows() {
	return {
		run: await self.slothlet.context.run({ a: 1 }, () => reads()),
		nested: await self.slothlet.context.run({ a: 1 }, () => self.slothlet.context.run({ b: 1 }, () => reads())),
		scope: await self.slothlet.context.scope({ context: { a: 1 }, fn: () => reads() }),
		view: await self.slothlet.context.run.self({ a: 1 }, (view) => ({ own: code(() => view.slothlet.diag?.reference?.x) }))
	};
}
