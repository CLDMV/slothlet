/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_sync_leaf_thenable/a/use.mjs
 *	@Date: 2026-11-03T04:45:11-08:00 (1793709911)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:32:11-08:00 (1796985131)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `a` for the sync-leaf-thenable tests (#599): the only module allowed to call
 * `c.vault.secret`. It awaits `b`'s leaves, and `b`'s thenables must not borrow its rights.
 *
 * @module api_tests/api_test_sync_leaf_thenable/a/use
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Await a `b.give` leaf, as the issue's repro does.
 * @param {string} leaf - Which `b.give` leaf.
 * @param {...*} args - Its arguments.
 * @returns {Promise<*>} What awaiting its result produced.
 * @public
 * @example
 * await api.a.use.give("syncThen", "whoami"); // { ok: true, value: "b.give.syncThen" }
 */
export async function give(leaf, ...args) {
	return await self.b.give[leaf](...args);
}

/**
 * Call the vault directly, as this module.
 * @param {"secret"|"whoami"} [target="secret"] - Which vault leaf.
 * @returns {Promise<*>} The vault's answer.
 * @public
 * @example
 * await api.a.use.direct(); // "s3cret"
 */
export async function direct(target = "secret") {
	return target === "whoami" ? self.c.vault.whoami() : self.c.vault.secret();
}

/**
 * Run a function another module handed out, inside this module's own call.
 * @param {Function} fn - The function.
 * @param {...*} args - Its arguments.
 * @returns {Promise<*>} What it returned.
 * @public
 * @example
 * await api.a.use.run(await api.b.give.helper(), "whoami");
 */
export async function run(fn, ...args) {
	return await fn(...args);
}

/**
 * The reverse case (#597): hand `b` a thenable of this module's own, which `b` awaits. Its code is this
 * module's and keeps this module's rights.
 * @param {"secret"|"whoami"} [target="secret"] - Which vault leaf.
 * @returns {Promise<*>} The outcome of the call made inside `then`.
 * @public
 * @example
 * await api.a.use.supply(); // { ok: true, value: "s3cret" }
 */
export async function supply(target = "secret") {
	let outcome;
	await self.b.take.awaitIt({
		then(resolve) {
			try {
				outcome = Promise.resolve(target === "whoami" ? self.c.vault.whoami() : self.c.vault.secret()).then(
					(value) => ({ ok: true, value }),
					(error) => ({ ok: false, code: error?.code ?? String(error) })
				);
			} catch (error) {
				outcome = { ok: false, code: error?.code ?? String(error) };
			}
			resolve();
		}
	});
	return outcome;
}

/**
 * Await a `b.give` leaf that fails, and report only that it failed, without reading the error.
 * @param {string} leaf - Which `b.give` leaf.
 * @param {...*} args - Its arguments.
 * @returns {Promise<boolean>} True when it threw or rejected.
 * @public
 * @example
 * await api.a.use.fails("failWithGetter"); // true
 */
export async function fails(leaf, ...args) {
	try {
		await self.b.give[leaf](...args);
		return false;
	} catch {
		return true;
	}
}

/**
 * Make three calls to an unloaded node, then a synchronous marker, and wait for all three, recording the order
 * the events land in on a shared log (#1132).
 * @param {"secret"|"whoami"} [target="whoami"] - Which vault leaf each call makes.
 * @returns {Promise<Array<string>>} The log: marker, the applies, then the resumes, in the order they happened.
 * @public
 * @example
 * await api.a.use.order(); // ["marker", "apply1", "apply2", "apply3", "resume1", "resume2", "resume3"]
 */
export async function order(target = "whoami") {
	const log = (globalThis[Symbol.for("slothlet.test.1254.order")] = []);
	const waits = [1, 2, 3].map((n) => self.b.give.mark(n, target).then(() => log.push(`resume${n}`)));
	log.push("marker");
	await Promise.all(waits);
	return log;
}

/**
 * Start a pre-load call that never settles, and report what awaiting it came back with, for the shutdown rows
 * (#1132).
 * @returns {Promise<{ok: boolean, code?: string}>} What the call settled with, as this module saw it.
 * @public
 * @example
 * const seen = await api.a.use.hangReport(); // { ok: false, code: "INSTANCE_SHUT_DOWN" } after a shutdown
 */
export async function hangReport() {
	try {
		await self.b.give.hang();
		return { ok: true };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error?.message ?? error) };
	}
}

/**
 * Make a pre-load call through this module's view of `self` and drop its promise, for the unhandled-rejection
 * rows (#745, #1254).
 * @param {string} leaf - Which `b.give` leaf.
 * @param {...*} args - Its arguments.
 * @returns {Promise<string>} The literal `"dropped"`.
 * @public
 * @example
 * await api.a.use.drop("rejects", new Error("x")); // the dropped promise rejects on its own
 */
export async function drop(leaf, ...args) {
	self.b.give[leaf](...args);
	return "dropped";
}

/**
 * Make a pre-load call through this module's view, hand the pending promise to `b` to await, and give back what
 * it settled with, for the second-view-pass row (#1254).
 * @param {string} leaf - Which `b.give` leaf.
 * @param {...*} args - Its arguments.
 * @returns {Promise<*>} What the call settled with, as this module caught or received it.
 * @public
 * @example
 * await api.a.use.rehand("rejects", new Error("x")); // throws the crossed error
 */
export async function rehand(leaf, ...args) {
	try {
		return await self.b.take.awaitIt(self.b.give[leaf](...args));
	} catch (error) {
		return { ok: false, name: error?.name, message: error?.message, code: error?.code };
	}
}
