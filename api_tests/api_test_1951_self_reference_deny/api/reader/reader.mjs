/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/api/reader/reader.mjs
 *	@Date: 2026-12-21T18:51:57-08:00 (1797907917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:55-08:00 (1798824835)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the deny rules name as their caller: reads every route a self-reference under an added
 * object opens, and reports what each read answered or was refused with.
 * @module api_test_1951_self_reference_deny/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/** The route through the added object each shape's reference to itself runs: the reference a row reads through. */
const REFERENCE = {
	self: ["self"],
	ring: ["peer", "peer"],
	two: ["a", "b", "root"],
	fn: ["fn", "owner"],
	child: ["a", "me"]
};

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
		await as("listX", () => Object.keys(self.syn.x ?? {}).join(","))
	]);
}

/**
 * Read every route one shape's self-reference opens, in one order: the reads, then the listing a reader does of the
 * node and of the reference, then the change and the removal, then the read that reports what the removal left. The
 * shape names the route the reference runs (`self`, `ring`, `two`, `fn`, `child`).
 * @param {"self"|"ring"|"two"|"fn"|"child"} shape - Which shape's reference to read through.
 * @returns {Promise<Object<string, string>>} How each route ended.
 */
export async function routes(shape) {
	const reference = REFERENCE[shape].reduce((object, key) => object?.[key], self.syn.x);
	const again = REFERENCE[shape].reduce((object, key) => object?.[key], reference);
	const raw = (read) => {
		try {
			return read();
		} catch (error) {
			return `throw: ${error?.code ?? String(error)}`;
		}
	};
	const at = async (name, read) => [name, await attempt(read)];
	const as = async (name, read) => [name, await identity(read)];
	return Object.fromEntries([
		await at("read", () => reference?.secret),
		await at("read2", () => again?.secret),
		await as("identity", () => (reference === undefined ? "absent" : reference === self.syn.x ? "node" : "other")),
		["keysNode", raw(() => Object.keys(self.syn.x ?? {}).join(","))],
		["keysRef", raw(() => Object.keys(reference ?? {}).join(","))],
		await at("has", () => Reflect.has(reference ?? {}, "secret")),
		await as("descriptor", () => {
			const descriptor = Object.getOwnPropertyDescriptor(reference ?? {}, "secret");
			return descriptor === undefined ? "undefined" : `ok: ${String(descriptor.value)}`;
		}),
		[
			"json",
			raw(() => {
				try {
					JSON.stringify(self.syn.x);
					return "no throw";
				} catch (error) {
					return `throw: ${error?.code ?? error?.constructor?.name ?? String(error)}`;
				}
			})
		],
		await as("write", async () => {
			try {
				reference.secret = "w";
				return "written";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await as("del", async () => {
			try {
				delete reference.secret;
				return "deleted";
			} catch (error) {
				return `throw: ${error?.code ?? String(error)}`;
			}
		}),
		await at("readAfter", () => reference?.secret)
	]);
}

/**
 * Read one dotted path from the module's `self`, as the issue's own reader does, and report the value or the refusal.
 * @param {string} path - The dotted path to read.
 * @returns {string} The value as a string, or the code the read was refused with.
 */
export function read(path) {
	try {
		return String(path.split(".").reduce((o, k) => o[k], self));
	} catch (e) {
		return e.code ?? e.name;
	}
}

/** The exports each ring mounted with every object exported holds, in ring order. */
const RING_SIDES = {
	ring2: ["x", "y"],
	ring3: ["x", "y", "z"]
};

/**
 * Read each export's side of a ring mounted with every object exported: one hop along the ring and two, each ending
 * in a `.secret` read. A deny on one export's subtree refuses every read beneath it, and the reads that reach the
 * denied export's own value through a neighbour's reference answer through the node that fronts it — what the rows
 * assert stays refused through every re-apply.
 * @param {"ring2"|"ring3"} shape - Which ring is mounted.
 * @returns {Promise<Object<string, string>>} Per export, `one` and `two`, the two reads' answers.
 */
export async function ringSides(shape) {
	const sides = RING_SIDES[shape];
	const out = {};
	for (const name of sides) {
		const one = ["peer"].reduce((object, key) => object?.[key], self.syn[name]);
		const two = ["peer", "peer"].reduce((object, key) => object?.[key], self.syn[name]);
		out[name] = await attempt(() => one?.secret);
		out[`${name}2`] = await attempt(() => two?.secret);
	}
	return out;
}

/**
 * Read the members of whatever is mounted at `syn.x`, or at `syn` itself.
 * @param {"array"|"fn"|"plain"|"inst"|"top"} shape - Which shape is mounted at `syn.x`, or `"top"` for a plain object at `syn`.
 * @returns {string} The members read, as JSON, `"absent"` with nothing mounted, or how the read threw.
 */
export function members(shape) {
	try {
		const x = shape === "top" ? self.syn : self.syn?.x;
		if (x === undefined) return "absent";
		return JSON.stringify(shape === "array" ? [x[0], x[1]?.v, x[2]?.[0]] : [x.k, x.n, x.inner?.v]);
	} catch (error) {
		return `throw: ${error?.code ?? error?.constructor?.name ?? String(error)}`;
	}
}

/**
 * Write one top-level and one nested member of whatever is mounted at `syn.x`, or at `syn` itself.
 * @param {"array"|"fn"|"plain"|"inst"|"top"} shape - Which shape is mounted, as for {@link members}.
 * @returns {void}
 */
export function write(shape) {
	const x = shape === "top" ? self.syn : self.syn.x;
	if (shape === "array") {
		x[0] = "RUNTOP";
		x[1].v = "RUN";
	} else {
		x.k = "RUNTOP";
		x.inner.v = "RUN";
	}
}

/**
 * Open a run from this module and read the members at its start and again once `between` has settled.
 * @param {"array"|"fn"|"plain"|"inst"|"top"} shape - Which shape is mounted, as for {@link members}.
 * @param {Function} between - Resolves once the host has made its change.
 * @param {boolean} [writes=false] - Whether the run writes to the members before the second read.
 * @returns {Promise<{before: string, after: string}>} The two reads.
 */
export async function held(shape, between, writes = false) {
	return self.slothlet.context.run({}, async () => {
		const before = members(shape);
		await between();
		if (writes) write(shape);
		return { before, after: members(shape) };
	});
}
