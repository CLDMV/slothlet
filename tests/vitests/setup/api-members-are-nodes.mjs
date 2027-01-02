/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/api-members-are-nodes.mjs
 *	@Date: 2026-12-12T05:10:00-08:00 (1797081000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:10:00-08:00 (1797081000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every object or function member of every fixture's api is a node, and a reader a rule denies everything is
 * refused it by every operation. The walk reads each fixture loaded as the base folder and mounted with `api.add`, eager and
 * lazy, under the matrix pairs `all-api-structures` keeps.
 *
 * @description
 * 1. Every object or function member, at every depth, is a proxy and `api.slothlet.node(member)` reports it. A member
 *    without a report fails; only the values in {@link EXCEPTIONS} stay as they are, each with its reason.
 * 2. A module no rule lets reach anything (a deny on `**`, then the deny policy alone) is handed each of those members and
 *    makes one operation on it: a read, a method call, a write, a definition, a deletion, a descriptor (and the getter and
 *    setter taken from it), `in` and `keys`. Every read, call, write, definition and deletion is refused. What the docs do not
 *    promise (`in`, `keys`) is held to what a node answers today, marked in {@link TODAY}. Writes run on an api of their own.
 *
 * The cases live here; each `api-members-are-nodes-part-NN` file runs its part of the sorted fixture folders.
 * @module tests/vitests/setup/api-members-are-nodes
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { types } from "node:util";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "./vitest-helper.mjs";
import { foldersOfPart } from "./all-api-structures.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_TESTS = path.resolve(HERE, "../../../api_tests");
const READER = path.join(HERE, "members-reader", "reader");
const EMPTY = path.join(HERE, "members-reader", "empty");

/** How many files the fixture folders are spread over; one `api-members-are-nodes-part-NN.test.vitest.mjs` per part. */
export const MEMBER_WALK_PARTS = 6;

/** Fixtures that cannot be loaded as they are (they exist to be refused). */
const UNLOADABLE = new Set(["smart_flatten/api_smart_flatten_bad_module"]);

/**
 * The values that stay as they are, each with why: a node is not made of them.
 * @type {Array<[string, function(*): boolean, string]>}
 */
export const EXCEPTIONS = [
	["Map", (value) => types.isMap(value), "a built-in that carries its data: held as a value, as a wrapper's own member is"],
	["Set", (value) => types.isSet(value), "a built-in that carries its data: held as a value"],
	["WeakMap", (value) => types.isWeakMap(value), "a built-in that carries its data: held as a value"],
	["WeakSet", (value) => types.isWeakSet(value), "a built-in that carries its data: held as a value"],
	["Date", (value) => types.isDate(value), "a built-in that carries its data: held as a value"],
	["RegExp", (value) => types.isRegExp(value), "a built-in that carries its data: held as a value"],
	["ArrayBuffer", (value) => types.isAnyArrayBuffer(value), "a built-in that carries its data: held as a value"],
	["typed array or DataView", (value) => ArrayBuffer.isView(value), "a built-in that carries its data: held as a value"],
	["Error", (value) => types.isNativeError(value), "an error is held as a value"],
	["Promise", (value) => types.isPromise(value), "a promise is held as a value until it settles"]
];

/** What a node answers today where the docs promise nothing, for a reader refused everything. */
const TODAY = { in: true, keys: false };

/** An operation's answer is a refusal. */
const REFUSED = /^(PERMISSION_DENIED|LOOSE_SET_NOT_OWNED|LOOSE_SET_UNATTRIBUTED|API_)/;

const MAX_DEPTH = 6;
const MAX_NODES = 120;
const MAX_KEYS = 2;

/**
 * The matrix pairs `all-api-structures` keeps, as configs.
 * @returns {Array<{name: string, mode: string, runtime: string, hook: boolean}>} One config for each mode and runtime.
 */
function matrix() {
	const seen = new Map();
	for (const { config } of getMatrixConfigs({})) {
		if ((config.runtime === "async") === Boolean(config.hook?.enabled)) continue;
		const key = `${config.runtime}_${config.mode}`;
		if (!seen.has(key)) seen.set(key, { name: key, mode: config.mode, runtime: config.runtime, hook: Boolean(config.hook?.enabled) });
	}
	return [...seen.values()];
}

/**
 * Why a value is allowed to stay as it is, or null.
 * @param {*} value - The value.
 * @returns {string|null} The name of its exception.
 */
const exceptionOf = (value) => {
	for (const [name, test] of EXCEPTIONS) if (test(value)) return name;
	return null;
};

/**
 * Walk an api tree and collect every object or function member, at every depth.
 * @param {object} api - The api.
 * @param {object} root - Where to start.
 * @param {string[]} at - The path of the root.
 * @param {boolean} lazy - Whether to load each node before reading it.
 * @returns {Promise<{members: Array<{path: string[], node: *, viaGetter: boolean}>, failures: string[]}>} The members and what is wrong with them.
 */
async function walk(api, root, at, lazy) {
	const members = [];
	const failures = [];
	const seen = new Set();
	const visit = async (node, keys, viaGetter, depth) => {
		if (members.length >= MAX_NODES || depth > MAX_DEPTH || node === null || (typeof node !== "object" && typeof node !== "function"))
			return;
		if (seen.has(node)) return;
		seen.add(node);
		if (lazy) {
			try {
				await node;
			} catch {
				return;
			}
		}
		if (keys.length > at.length) {
			const exception = exceptionOf(node);
			if (exception === null) {
				let report = null;
				try {
					report = api.slothlet.node(node);
				} catch {
					report = null;
				}
				if (!types.isProxy(node)) failures.push(`${keys.join(".")}: raw (not a proxy)`);
				else if (!report) failures.push(`${keys.join(".")}: no report`);
				members.push({ path: keys, node, viaGetter });
			} else return;
		}
		let own;
		try {
			own = Object.keys(node);
		} catch {
			return;
		}
		for (const key of own) {
			if (keys.length === 0 && ["slothlet", "shutdown", "destroy", "initialize"].includes(key)) continue;
			let descriptor;
			try {
				descriptor = Reflect.getOwnPropertyDescriptor(node, key);
			} catch {
				continue;
			}
			let child;
			try {
				child = node[key];
			} catch {
				continue;
			}
			await visit(child, [...keys, key], viaGetter || (descriptor !== undefined && !("value" in descriptor)), depth + 1);
		}
	};
	await visit(root, at, false, 0);
	return { members, failures };
}

/**
 * Build an api for one fixture, as the base folder or mounted, with the reader module mounted beside it.
 * @param {string} dir - The fixture folder.
 * @param {{mode: string, runtime: string, hook: boolean}} setup - The matrix entry.
 * @param {string} start - `base` or `mount`.
 * @param {object|undefined} permissions - The permissions config.
 * @returns {Promise<object|null>} The api, or null when the fixture does not load.
 */
async function build(dir, setup, start, permissions) {
	const config = {
		mode: setup.mode,
		runtime: setup.runtime,
		silent: true,
		...(setup.hook ? { hook: true } : {}),
		...(permissions ? { permissions } : {})
	};
	let api;
	try {
		api = await slothlet({ ...config, base: start === "base" ? dir : EMPTY });
		if (start === "mount") await api.slothlet.api.add("mnt", dir);
		await api.slothlet.api.add("zzreader", READER, { id: "zzreader" });
	} catch {
		try {
			await api?.slothlet.shutdown();
		} catch {
			/* nothing to shut down */
		}
		return null;
	}
	return api;
}

/**
 * Describe one operation's answer as a short cause.
 * @param {{ok?: *, error?: string}|undefined} answer - What the reader returned.
 * @returns {string} The answer, short.
 */
const shown = (answer) =>
	answer === undefined ? "no answer" : answer.error !== undefined ? `ERR ${answer.error}` : `ok ${JSON.stringify(answer.ok)}`;

/**
 * Register the walk for one part of the fixture folders.
 * @param {number} part - The part, from 1 to {@link MEMBER_WALK_PARTS}.
 * @returns {void}
 * @example
 * describeMembersAreNodes(1);
 */
export function describeMembersAreNodes(part) {
	if (!Number.isInteger(part) || part < 1 || part > MEMBER_WALK_PARTS) throw new RangeError(`part ${part} is not 1..${MEMBER_WALK_PARTS}`);
	const folders = foldersOfPart(part);
	const setups = matrix();
	const RULES = { mode: "on", policy: "allow", rules: [{ caller: "zzreader.**", target: "**", effect: "deny" }] };
	const POLICY = { mode: "on", policy: "deny", rules: [] };

	describe.each(setups)("every member of a fixture is a node, and a reader with no rights is refused it > $name", (setup) => {
		describe.each(["base", "mount"])("%s", (start) => {
			it.each(folders)("%s: the members are nodes", { timeout: 120000 }, async (folder) => {
				if (UNLOADABLE.has(folder)) return;
				const dir = path.join(API_TESTS, folder);
				const api = await build(dir, setup, start, RULES);
				if (api === null) return;
				try {
					const root = start === "base" ? api : api.mnt;
					const { failures } = await walk(api, root, start === "base" ? [] : ["mnt"], setup.mode === "lazy");
					for (const line of failures) console.log(`WALK-MEMBER ${folder}|${setup.name}|${start}|${line}`);
					expect(failures).toEqual([]);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			describe.each([
				["rules", RULES],
				["policy", POLICY]
			])("%s", (policyName, permissions) => {
				it.each(folders)("%s: a reader refused everything is refused every member", { timeout: 180000 }, async (folder) => {
					if (UNLOADABLE.has(folder)) return;
					const dir = path.join(API_TESTS, folder);
					const api = await build(dir, setup, start, permissions);
					if (api === null) return;
					const writer = await build(dir, setup, start, permissions);
					const failures = [];
					try {
						const root = start === "base" ? api : api.mnt;
						const { members } = await walk(api, root, start === "base" ? [] : ["mnt"], setup.mode === "lazy");
						const writeMembers = writer
							? (await walk(writer, start === "base" ? writer : writer.mnt, start === "base" ? [] : ["mnt"], setup.mode === "lazy")).members
							: [];
						const ask = async (target, member, key, op) => {
							try {
								return await target.zzreader.run(member.node, key, op);
							} catch (error) {
								return { error: String(error?.code ?? error?.name ?? "threw") };
							}
						};
						const keysOf = (node) => {
							try {
								return Object.keys(node)
									.filter((key) => typeof key === "string")
									.slice(0, MAX_KEYS);
							} catch {
								return [];
							}
						};
						for (const member of members) {
							const label = `${member.path.join(".")}${member.viaGetter ? " [below a getter]" : ""}`;
							for (const key of keysOf(member.node)) {
								for (const op of ["read", "call", "descriptor", "descriptorAccessors", "in", "keys"]) {
									const answer = await ask(api, member, key, op);
									let bad = false;
									if (op === "read" || op === "call") bad = answer?.error === undefined || !REFUSED.test(answer.error);
									else if (op === "descriptor") bad = answer?.ok !== "none";
									else if (op === "descriptorAccessors")
										bad = !(
											answer?.ok === "none" ||
											(typeof answer?.ok === "string" && answer.ok.split(",").every((part) => REFUSED.test(part) || part === ""))
										);
									else if (op === "in") bad = answer?.ok !== TODAY.in;
									else if (op === "keys") bad = answer?.ok !== TODAY.keys;
									if (bad) failures.push(`${label}|${op}|${key}|${shown(answer)}`);
								}
							}
						}
						for (const member of writeMembers) {
							const label = `${member.path.join(".")}${member.viaGetter ? " [below a getter]" : ""}`;
							const key = keysOf(member.node)[0] ?? "x";
							for (const op of ["write", "define", "delete"]) {
								const answer = await ask(writer, member, key, op);
								if (answer?.error === undefined || !REFUSED.test(answer.error)) failures.push(`${label}|${op}|${key}|${shown(answer)}`);
							}
						}
						for (const line of failures) console.log(`WALK-REFUSAL ${folder}|${setup.name}|${start}|${policyName}|${line}`);
						expect(failures).toEqual([]);
					} finally {
						await api.slothlet.shutdown();
						await writer?.slothlet.shutdown();
					}
				});
			});
		});
	});
}
