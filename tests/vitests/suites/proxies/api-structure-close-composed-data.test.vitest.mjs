/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-composed-data.test.vitest.mjs
 *	@Date: 2026-12-20T16:49:46-08:00 (1797814186)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:26:34-08:00 (1797816394)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node whose value holds members composed onto it from more than one file is api structure, whatever
 * the value itself is: a folder whose object or class-instance default sits beside another file, and a file whose
 * object default sits beside named exports, are refused closing — `API_STRUCTURE_CLOSE_REFUSED` — in eager and lazy
 * mode alike, like any other api node. The lone value a single file exports still closes (an object file, an
 * instance file), and the option on closes the composed node as the option always has.
 * @module tests/vitests/suites/proxies/api-structure-close-composed-data
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_composed_close");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const KINDS = ["freeze", "seal", "preventExtensions"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answer = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

/** The members a composed node answers, so a refused close is checked to have changed none of them. */
const MEMBERS = {
	objf: async (node) => [node.n, node.other],
	instf: async (node) => [await node.who(), node.other()],
	objn: async (node) => [node.n, node.extra, await node.ex()]
};

describe.each(CONFIGS)("a node composed of more than one file is structure ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/** Load the instance; the lazy rows await their node before asking, the await-first rule the lazy answers follow. */
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
	};

	it.each(
		[
			["an object default beside another file", "objf"],
			["a class-instance default beside another file", "instf"],
			["an object default beside named exports in one file", "objn"]
		].flatMap(([label, name]) => KINDS.map((kind) => [`${label}: ${kind}`, name, kind]))
	)("%s is refused, and the node stays open with its members", async (_label, name, kind) => {
		await load();
		const node = await api[name];
		expect(answer(() => Object[kind](node))).toBe(REFUSED);
		expect(Object.isExtensible(node)).toBe(true);
		expect(await MEMBERS[name](node)).toEqual(await MEMBERS[name](await api[name]));
	});

	it.each(["objf", "instf", "objn"])("%s keeps taking a plain member write after a refused close", async (name) => {
		await load();
		const node = await api[name];
		expect(answer(() => Object.freeze(node))).toBe(REFUSED);
		node.written = 5;
		expect(node.written).toBe(5);
	});
});

describe("a lone value a single file exports still closes", () => {
	it.each([
		["an object file", "obj"],
		["a class-instance file", "inst"]
	])("%s closes in both modes", async (_label, name) => {
		for (const mode of ["eager", "lazy"]) {
			const api = await slothlet({ base: FIXTURE, mode, runtime: "async", silent: true });
			const node = await api[name];
			try {
				expect(answer(() => Object.freeze(node))).toBe("ok");
				expect(Object.isFrozen(node)).toBe(true);
			} finally {
				await api.slothlet.shutdown();
			}
		}
	});
});

describe("the option on closes a composed node as it always has", () => {
	it.each(["objf", "instf", "objn"])("%s is taken", async (name) => {
		const api = await slothlet({
			base: FIXTURE,
			mode: "eager",
			runtime: "async",
			silent: true,
			api: { mutations: { freeze: true } }
		});
		try {
			const node = await api[name];
			expect(answer(() => Object.freeze(node))).toBe("ok");
			expect(Object.isExtensible(node)).toBe(false);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
