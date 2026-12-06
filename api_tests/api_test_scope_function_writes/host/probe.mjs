/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_scope_function_writes/host/probe.mjs
 *	@Date: 2026-11-30T20:42:53-08:00 (1796100173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:46:18-08:00 (1796100378)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Writes to a function node's own properties and prototype inside a full-isolation scope, from module code through
 * `self`, and closes the scope's views.
 * @module api_test_scope_function_writes.probe
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The writes from the issue, and what the scope reads back.
 * @returns {object} The reads inside the scope.
 */
function write() {
	self.victim.v.Account.inScope = 1;
	self.victim.v.Account.prototype.inScope = 1;
	Object.getOwnPropertyDescriptor(self.victim.v, "Account").value.viaDesc = 1;
	self.victim.v.echo.prototype.inScope = 1;
	return {
		own: self.victim.v.Account.inScope,
		proto: self.victim.v.Account.prototype.inScope,
		desc: self.victim.v.Account.viaDesc,
		echo: self.victim.v.echo.prototype.inScope
	};
}

/**
 * Close a view with each of the three operations, each on a fresh target.
 * @param {function(): object} pick - Returns the view to close.
 * @returns {object} `ok` or the error name, per operation.
 */
function closeAll(pick) {
	const out = {};
	for (const [name, op, check] of [
		["preventExtensions", Object.preventExtensions, (v) => !Object.isExtensible(v)],
		["seal", Object.seal, Object.isSealed],
		["freeze", Object.freeze, Object.isFrozen]
	]) {
		try {
			const view = pick(name);
			op(view);
			out[name] = check(view) ? "ok" : "not closed";
		} catch (error) {
			out[name] = error?.name ?? "error";
		}
	}
	return out;
}

/**
 * A full-isolation scope with no tree of its own.
 * @returns {Promise<object>} The reads inside the scope.
 */
export function plain() {
	return self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => write() });
}

/**
 * A full-isolation scope that mounts a module first, so it has a tree of its own.
 * @param {string} extra - The folder to mount.
 * @returns {Promise<object>} The reads inside the scope.
 */
export function forked(extra) {
	return self.slothlet.context.scope({
		context: {},
		isolation: "full",
		fn: async () => {
			await self.slothlet.api.add("extra", extra);
			return write();
		}
	});
}

/**
 * Close the scope's views of an object node, of a file's node and of a class node.
 * @returns {Promise<object>} The outcome per view and operation.
 */
export function close() {
	return self.slothlet.context.scope({
		context: {},
		isolation: "full",
		fn: () => ({
			cfg: closeAll(() => self.victim.v.cfg),
			proto: closeAll(() => self.victim.v.echo.prototype)
		})
	});
}
