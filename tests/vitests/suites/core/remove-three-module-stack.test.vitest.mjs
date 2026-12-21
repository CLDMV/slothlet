/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-three-module-stack.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removing adds from a stack of three over one member, in every order, leaves what the remaining adds
 * leave (#1446).
 *
 * @description
 * Three modules are added at `tree.first`, each with a `cns` of its own (a function answering "m1", "m2" or "m3" with a
 * member `y1`, `y2` or `y3`), under `replace` or `merge-replace`. After each add the host writes on `tree.first.cns`:
 * an assigned member, one that does not list, a read-only one and an accessor, named with the add's number. The adds
 * are then removed one at a time, in each of the six orders. After each removal the api reads as a plain twin: a fresh
 * instance that makes only the remaining adds, in the order they were made, each followed by the host's writes made
 * after it. The reading covers what `tree.first` lists in its order, what `tree.first.cns` answers, its members in
 * their order with their descriptors, and what each member that is a function answers.
 *
 * The rows run with no reload, and with a reload by path of `tree.first` made after the adds and before the removals.
 *
 * Every row runs in eager and lazy mode, on the async and live runtimes, with permissions off, on with the allow
 * policy, and on with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/remove-three-module-stack
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

let root = null;
let base = null;

beforeAll(() => {
	root = makeTestTmpDirSync("remove-three-module-stack");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
	for (const n of ["1", "2", "3"]) {
		const folder = path.join(root, `s${n}`, "first", "cns");
		mkdirSync(folder, { recursive: true });
		writeFileSync(
			path.join(folder, "cns.mjs"),
			`export default function () {\n\treturn "m${n}";\n}\nexport function y${n}() {\n\treturn "y${n}";\n}\n`
		);
	}
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** The configurations every row runs under. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "allow", "deny"])
			CONFIGS.push({
				name: `${mode}/${runtime}/permissions ${permissions === "off" ? "off" : `on (${permissions})`}`,
				config: {
					mode,
					runtime,
					...(permissions === "allow" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {}),
					...(permissions === "deny"
						? {
								permissions: { mode: "on", policy: "deny", owner: true, rules: [{ caller: "tree.**", target: "tree.**", effect: "allow" }] }
							}
						: {})
				}
			});

/** The stacks: the collision mode of m1, m2 and m3. */
const STACKS = [
	["replace", "replace", "merge-replace"],
	["replace", "merge-replace", "replace"],
	["replace", "replace", "replace"],
	["merge-replace", "replace", "merge-replace"]
];

/** Every order of removing the three adds. */
const ORDERS = [
	["m1", "m2", "m3"],
	["m1", "m3", "m2"],
	["m2", "m1", "m3"],
	["m2", "m3", "m1"],
	["m3", "m1", "m2"],
	["m3", "m2", "m1"]
];

/**
 * Await every node on the path to `tree.first.cns`.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function settle(api) {
	await api.tree;
	await api.tree.first;
	await api.tree.first.cns;
}

/**
 * What calling a function answers, or what it throws.
 * @param {Function} fn - The function.
 * @returns {unknown} The answer.
 */
function answer(fn) {
	try {
		return fn();
	} catch (error) {
		return `throws ${error?.code ?? error?.message}`;
	}
}

/**
 * What a node reads as: what calling it answers, the members it lists in its own order (leaving out a function's own
 * `length`, `name` and `prototype`), and each of them by its descriptor; a member that is a function by what it answers.
 * @param {Function} node - The node.
 * @returns {{call: unknown, keys: string[], members: object}} The reading.
 */
function readNode(node) {
	const keys = [];
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		keys.push(key);
		const descriptor = Object.getOwnPropertyDescriptor(node, key);
		if ("value" in descriptor) {
			const value = typeof descriptor.value === "function" ? `fn:${answer(descriptor.value)}` : descriptor.value;
			members[key] = { value, writable: descriptor.writable, enumerable: descriptor.enumerable };
		} else members[key] = { get: node[key], set: typeof descriptor.set, enumerable: descriptor.enumerable };
	}
	return { call: answer(node), keys, members };
}

/**
 * What `tree.first` lists, in its order, with what `tree.first.cns` reads as.
 * @param {object} api - The api.
 * @returns {Promise<object>} The reading.
 */
async function readAll(api) {
	await settle(api);
	return { first: Object.keys(api.tree.first), cns: readNode(api.tree.first.cns) };
}

/**
 * Write onto `tree.first.cns` as the host: an assigned member, a writable one that does not list, a read-only one and
 * an accessor, each named with `tag`.
 * @param {object} api - The api.
 * @param {string} tag - The letter the members are named with.
 * @returns {void}
 */
function hostWrite(api, tag) {
	const node = api.tree.first.cns;
	node[`x${tag}`] = 1;
	Object.defineProperty(node, `ne${tag}`, { value: "n", writable: true, enumerable: false, configurable: true });
	Object.defineProperty(node, `ro${tag}`, { value: "r", writable: false, enumerable: true, configurable: true });
	Object.defineProperty(node, `acc${tag}`, {
		get() {
			return "g";
		},
		enumerable: true,
		configurable: true
	});
}

for (const { name, config } of CONFIGS) {
	/**
	 * An instance on the fixture with `tree.first.cns` loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
		await settle(api);
		return api;
	}

	/**
	 * Add the given modules at `tree.first` in order, each under its mode in the stack, each followed by the host's writes.
	 * @param {object} api - The api.
	 * @param {string[]} stack - The collision modes of m1, m2 and m3.
	 * @param {string[]} ids - The modules to add.
	 * @returns {Promise<void>}
	 */
	async function addAll(api, stack, ids) {
		for (const id of ids) {
			const n = id.slice(1);
			await api.slothlet.api.add("tree.first", path.join(root, `s${n}`, "first"), { id, collision: { mode: stack[Number(n) - 1] } });
			await settle(api);
			hostWrite(api, n);
		}
	}

	/** The twin readings, by stack and remaining adds. */
	const twins = new Map();

	/**
	 * Read the twin: a fresh instance that makes only the remaining adds, each followed by the host's writes.
	 * @param {string[]} stack - The collision modes.
	 * @param {string[]} remaining - The remaining adds, in add order.
	 * @returns {Promise<object>} The reading.
	 */
	async function twin(stack, remaining) {
		const key = `${stack.join("/")}:${remaining.join(",")}`;
		if (!twins.has(key)) {
			const api = await make();
			try {
				await addAll(api, stack, remaining);
				twins.set(key, await readAll(api));
			} finally {
				await api.slothlet.shutdown();
			}
		}
		return twins.get(key);
	}

	describe(`removing adds from a stack of three leaves what the remaining adds leave (#1446) - ${name}`, () => {
		for (const stack of STACKS)
			for (const reloaded of [false, true])
				for (const order of ORDERS) {
					it(`reads as the twin after each removal: ${stack.join("/")}${reloaded ? ", a reload by path," : ""} removing ${order.join(" then ")}`, async () => {
						const api = await make();
						try {
							await addAll(api, stack, ["m1", "m2", "m3"]);
							if (reloaded) {
								await api.slothlet.api.reload("tree.first");
								await settle(api);
							}
							const removed = [];
							for (const id of order) {
								await api.slothlet.api.remove(id);
								removed.push(id);
								const remaining = ["m1", "m2", "m3"].filter((m) => !removed.includes(m));
								expect({ after: [...removed], reading: await readAll(api) }).toEqual({
									after: [...removed],
									reading: await twin(stack, remaining)
								});
							}
						} finally {
							await api.slothlet.shutdown();
						}
					});
				}
	});
}
