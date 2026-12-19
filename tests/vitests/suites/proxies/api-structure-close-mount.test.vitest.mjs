/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-mount.test.vitest.mjs
 *	@Date: 2026-12-12T08:53:05-08:00 (1797094385)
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
 * @fileoverview Mounting below a node that was closed (data frozen, sealed or made non-extensible) is refused with
 * `API_NODE_CLOSED` from the host and from a module: nothing is half-mounted, the node answers as before, and a later
 * `api.add` elsewhere works. A reload that brings a new file below such a node gives the path a node of its own.
 * @module tests/vitests/suites/proxies/api-structure-close-mount
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, cpSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_mount/api");
const EXTRA = resolve("api_tests/api_test_structure_close_mount/extra");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const TARGETS = [
	["an exported object", "cfg", async (node) => JSON.stringify(node)],
	["an exported array", "arr", async (node) => JSON.stringify(node)]
];
const CLOSINGS = [
	["Object.freeze", Object.freeze],
	["Object.seal", Object.seal],
	["Object.preventExtensions", Object.preventExtensions]
];

/**
 * The code of what a change throws, or its result.
 * @param {Function} change - The change.
 * @returns {Promise<*>} The answer.
 */
const answer = async (change) => {
	try {
		return await change();
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);

describe.each(CONFIGS)("mounting below a closed node ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	const copies = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
	});

	const load = async (base = FIXTURE) => (api = await slothlet({ base, mode, runtime, silent: true }));

	describe.each(TARGETS)("%s", (_label, path, read) => {
		describe.each(CLOSINGS)("closed by %s", (_name, close) => {
			it.each([
				["the host", (target) => api.slothlet.api.add(`${target}.extra`, EXTRA)],
				["a module", (target) => api.mounter.mount(`${target}.extra`, EXTRA)]
			])("%s is refused with API_NODE_CLOSED, nothing is mounted, and a later add elsewhere works", async (_who, mount) => {
				await load();
				await at(api, path);
				close(at(api, path));
				const before = await read(at(api, path));
				expect(await answer(() => mount(path))).toBe("API_NODE_CLOSED");
				expect(await read(at(api, path))).toEqual(before);
				expect(Reflect.ownKeys(at(api, path))).not.toContain("extra");
				await api.slothlet.api.add("other", EXTRA);
				expect(Object.keys(api.other)).toContain("e");
			});
		});
	});

	it("a node that was not closed takes the mount", async () => {
		await load();
		await api.slothlet.api.add("ns.w.extra", EXTRA);
		expect(Object.keys(api.ns.w.extra)).toContain("e");
	});
});

describe.each(CONFIGS)("mounting below a closed function folder, with the option on ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	const copies = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
	});

	// `ns.w` is the mounted self-named file's default function the load flattens onto its folder: the function a module
	// exports is api structure, so with the option off the closing is refused and the mount below it would take. The
	// option on is what lets the folder close, and a mount below a closed node is refused with API_NODE_CLOSED.
	const load = async (base = FIXTURE) =>
		(api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { freeze: true } } }));

	describe.each(CLOSINGS)("closed by %s", (_name, close) => {
		it.each([
			["the host", (target) => api.slothlet.api.add(`${target}.extra`, EXTRA)],
			["a module", (target) => api.mounter.mount(`${target}.extra`, EXTRA)]
		])("%s is refused with API_NODE_CLOSED, nothing is mounted, and a later add elsewhere works", async (_who, mount) => {
			await load();
			await at(api, "ns.w");
			close(at(api, "ns.w"));
			const before = await readAt(api);
			expect(await answer(() => mount("ns.w"))).toBe("API_NODE_CLOSED");
			expect(await readAt(api)).toEqual(before);
			expect(Reflect.ownKeys(at(api, "ns.w"))).not.toContain("extra");
			await api.slothlet.api.add("other", EXTRA);
			expect(Object.keys(api.other)).toContain("e");
		});
	});

	it("a reload that brings a new file below a closed function folder gives the path a node of its own", async () => {
		mkdirSync("tmp", { recursive: true });
		const base = mkdtempSync(resolve("tmp", "structure-close-mount-"));
		copies.push(base);
		cpSync(FIXTURE, base, { recursive: true });
		await load(base);
		await api.ns.w;
		Object.freeze(api.ns.w);
		writeFileSync(resolve(base, "ns/w/v.mjs"), "export function v() {\n\treturn 'v';\n}\n");
		await api.slothlet.reload();
		await api.ns.w;
		expect(Object.keys(api.ns.w)).toContain("v");
		expect(Object.isFrozen(api.ns.w)).toBe(false);
	});
});

/**
 * What the function folder answers read as, whether it closed or not.
 * @param {object} root - The api.
 * @returns {Promise<*>} Its answer.
 */
async function readAt(root) {
	return [typeof at(root, "ns.w"), await at(root, "ns.w")()];
}
