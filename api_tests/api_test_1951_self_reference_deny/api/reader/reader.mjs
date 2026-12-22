/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/api/reader/reader.mjs
 *	@Date: 2026-12-21T18:51:57-08:00 (1797907917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:30:22-08:00 (1797917422)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the deny rules name as their caller: reads every route a self-reference under an added
 * object opens, and reports what each read answered or was refused with.
 * @module api_test_1951_self_reference_deny/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run one read and report the value or the refusal code.
 * @param {Function} read - The read.
 * @returns {Promise<string>} `"undefined"`, `"null"`, `"object"`, the value, or the code the read was refused with.
 */
async function attempt(read) {
	try {
		const value = await read();
		if (value === undefined) return "undefined";
		if (value === null) return "null";
		if (typeof value === "object") return "object";
		return `ok: ${String(value)}`;
	} catch (error) {
		return `throw: ${error?.code ?? String(error)}`;
	}
}

/**
 * Read one identity comparison and report the label it gave, or the code the read was refused with.
 * @param {Function} read - The comparison.
 * @returns {Promise<string>} `"node"`, `"other"`, `"absent"`, or the code the read was refused with.
 */
async function identity(read) {
	try {
		return await read();
	} catch (error) {
		return `throw: ${error?.code ?? String(error)}`;
	}
}

/**
 * Read every route the suite asserts, on whatever is mounted under `syn`, in the order the routes run: the reads
 * first, then the change and the removal, then the read that reports what the removal left.
 * @returns {Promise<Object<string, string>>} How each route ended.
 */
export async function probe() {
	const at = async (name, read) => [name, await attempt(read)];
	const as = async (name, read) => [name, await identity(read)];
	// In order, never together: the change and the removal must run after the reads they are measured against.
	return Object.fromEntries([
		await at("direct", () => self.syn.x.secret),
		await at("selfRead", () => self.syn.x.self?.secret),
		await at("selfTwice", () => self.syn.x.self?.self?.secret),
		await at("selfThrice", () => self.syn.x.self?.self?.self?.secret),
		await as("selfIdentity", () => (self.syn.x.self === undefined ? "absent" : self.syn.x.self === self.syn.x ? "node" : "other")),
		await at("selfHas", () => Reflect.has(self.syn.x.self ?? {}, "secret")),
		await at("selfKeys", () => Object.keys(self.syn.x.self ?? {}).join(",")),
		await as("selfDescriptor", () => {
			const descriptor = Object.getOwnPropertyDescriptor(self.syn.x.self ?? {}, "secret");
			return descriptor === undefined ? "undefined" : `ok: ${String(descriptor.value)}`;
		}),
		await as("listX", () => Object.keys(self.syn.x ?? {}).join(",")),
		await as("selfWrite", async () => {
			try {
				self.syn.x.self.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("selfDelete", async () => {
			try {
				delete self.syn.x.self.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("selfReadAfter", () => self.syn.x.self?.secret),
		await at("arrayCycle", () => self.syn.x.list?.[0]?.secret),
		await as("instIdentity", () => (self.syn.x.inst === undefined ? "absent" : self.syn.x.inst.me === self.syn.x.inst ? "node" : "other")),
		await as("instTwice", () => (self.syn.x.inst === undefined ? "absent" : self.syn.x.inst.me?.me === self.syn.x.inst ? "node" : "other")),
		// The ring (#2005): `peer.peer` is back at the object. The reference two levels round answers as the node,
		// so its read, write and delete are the node's own, and the deny on the member's path holds through it.
		await at("ringSecret", () => self.syn.x.peer?.peer?.secret),
		await as("ringIdentity", () => (self.syn.x.peer === undefined ? "absent" : self.syn.x.peer?.peer === self.syn.x ? "node" : "other")),
		// #2006: the reference two levels down reaches back to the top through `a.b.root`.
		await at("deepSecret", () => self.syn.x.a?.b?.root?.secret),
		await as("deepIdentity", () => (self.syn.x.a === undefined ? "absent" : self.syn.x.a?.b?.root === self.syn.x ? "node" : "other")),
		// A function member holding the object: the reference through it answers as the node too.
		await at("fnSecret", () => self.syn.x.fn?.owner?.secret),
		await as("fnIdentity", () => (self.syn.x.fn === undefined ? "absent" : self.syn.x.fn?.owner === self.syn.x ? "node" : "other")),
		// A child pointing back at its parent.
		await at("childSecret", () => self.syn.x.child?.me?.secret),
		await as("childIdentity", () => (self.syn.x.child === undefined ? "absent" : self.syn.x.child?.me === self.syn.x ? "node" : "other")),
		// In order, never together: the change and the removal must run after the reads they are measured against.
		await as("ringWrite", async () => {
			try {
				self.syn.x.peer.peer.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("ringDelete", async () => {
			try {
				delete self.syn.x.peer.peer.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("ringReadAfter", () => self.syn.x.peer?.peer?.secret),
		await as("deepWrite", async () => {
			try {
				self.syn.x.a.b.root.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("deepDelete", async () => {
			try {
				delete self.syn.x.a.b.root.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("deepReadAfter", () => self.syn.x.a?.b?.root?.secret),
		await as("fnWrite", async () => {
			try {
				self.syn.x.fn.owner.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("fnDelete", async () => {
			try {
				delete self.syn.x.fn.owner.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("fnReadAfter", () => self.syn.x.fn?.owner?.secret),
		await as("childWrite", async () => {
			try {
				self.syn.x.child.me.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("childDelete", async () => {
			try {
				delete self.syn.x.child.me.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("childReadAfter", () => self.syn.x.child?.me?.secret)
	]);
}
