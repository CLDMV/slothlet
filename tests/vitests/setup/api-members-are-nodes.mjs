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
 *    without a report fails; only the values in {@link EXCEPTIONS} stay as they are, each with its reason. The walk has no
 *    member cap; the only limits are {@link MAX_DEPTH}, and reaching it is a failure, so a tree the depth limit cuts off
 *    cannot pass silently.
 * 2. A module no rule lets reach anything (a deny on `**`, then the deny policy alone) is handed each of those members and
 *    makes one operation on it: a read, a method call, a write, a definition, a deletion, a descriptor (and the getter and
 *    setter taken from it), `in` and `keys`. Every read, call, write, definition and deletion is refused. What the docs do
 *    not promise (`in`, `keys`) is held to what a node answers today, marked in {@link TODAY}. Writes run on an api of their
 *    own. The operations run on a sample spread evenly over the case's members, always including every member of the
 *    lifted-object fixture, and print how many members each case holds and how many were sampled.
 *
 * Nothing skips silently. A case that fails to build must be listed in {@link UNLOADABLE_CODES} with the exact error code
 * its mode must be refused with, and the row asserts the code. A subtree whose await throws must be listed in
 * {@link AWAIT_THROWS} with the code; anything else is a failure. A subtree a mode must leave out is listed in
 * {@link EXCLUDED_SUBTREES} with why, and the walk prints it. A case the walk cannot run at all is listed in
 * {@link NOT_WALKABLE} with why, and the rows print it instead of running. A case with no members must be listed in
 * {@link NO_MEMBERS}. A read, a key listing or a descriptor read that throws is a failure, listed or not.
 *
 * A fixture can be a container: {@link CONTAINERS} lists the fixture folders whose subfolders are each their own case, so a
 * folder of shared code inside the fixture stays outside every case's tree and the cases import it by relative path.
 *
 * The cases live here; each `api-members-are-nodes-part-NN` file runs its part of the sorted fixture folders.
 * @module tests/vitests/setup/api-members-are-nodes
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { types } from "node:util";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "./vitest-helper.mjs";
import { getAllApiTestFoldersSync } from "./vitest-helper.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_TESTS = path.resolve(HERE, "../../../api_tests");
const READER = path.join(HERE, "members-reader", "reader");
const EMPTY = path.join(HERE, "members-reader", "empty");

/** How many files the fixture folders are spread over; one `api-members-are-nodes-part-NN.test.vitest.mjs` per part. A part runs about ten minutes; more folders per part than that and the part is split further.*/
export const MEMBER_WALK_PARTS = 18;

/** How deep the walk descends. Reaching the limit with children left is a failure, not a stop. `api_test_deep_tree` needs 13. */
const MAX_DEPTH = 24;

/** How many members the operations part runs at most, spread evenly over the case's members. */
const REFUSAL_CAP = 120;

/** How many keys of a member the operations part tries. */
const MAX_KEYS = 2;

/**
 * Fixture folders walked as containers: each listed subfolder is its own case, and the container folder itself is never
 * walked. Shared code inside the container stays outside every case's tree this way.
 * @type {Map<string, string[]>}
 */
const CONTAINERS = new Map([["api_test_lifted_objects", ["ap", "layouts", "main", "mount", "rootlevel"]]]);

/**
 * Cases that cannot be loaded as they are, per mode: the error code the build must be refused with. A mode missing from a
 * case's entry must build. The rows assert the code, so a refusal that changes is a failure, not a skip.
 * @type {Record<string, Record<string, string>>}
 */
const UNLOADABLE_CODES = {
	"smart_flatten/api_smart_flatten_bad_module": { eager: "MODULE_IMPORT_FAILED", lazy: "MODULE_IMPORT_FAILED" },
	"api_test_lifted_objects/layouts": { eager: "MODULE_THENABLE_EXPORT" }
};

/**
 * Cases a mode cannot walk at all, each with why. The rows print the reason and answer nothing; this is a listing, not a
 * silent skip.
 * @type {Record<string, Record<string, string>>}
 */
const NOT_WALKABLE = {
	"api_test_load_apart_attribution": {
		eager: "never/never.mjs awaits a promise that never settles, so the eager build never finishes"
	}
};

/**
 * Subtrees a mode must leave out, each with why: awaiting them never settles, so the walk cannot reach past them.
 * @type {Record<string, Record<string, Record<string, string>>>}
 */
const EXCLUDED_SUBTREES = {
	"api_test_load_apart_attribution": {
		lazy: { never: "never/never.mjs awaits a promise that never settles" }
	}
};

/**
 * Subtrees whose await is refused on purpose, per mode: the dotted path from the case root (without a `mnt.` prefix) and the
 * error code the await must throw. Anything else that throws at await is a failure.
 * @type {Record<string, Record<string, Record<string, string>>>}
 */
const AWAIT_THROWS = {
	"api_test_lifted_objects/layouts": {
		lazy: { "thenable.ns": "MODULE_THENABLE_EXPORT", "thenableOrdinary.ns": "MODULE_THENABLE_EXPORT" }
	},
	"api_test_reject_then_addapi": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_export_cjs": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_export_cjs_proxy": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_getter": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_getter_file": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_inherited": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_inherited_file": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_nested_default": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_rpc_folder": { lazy: { session: "MODULE_THENABLE_EXPORT" } },
	"api_test_reject_then_static": { lazy: { session: "MODULE_THENABLE_EXPORT" } }
};

/**
 * Cases the walk legitimately finds no object or function member in, each with why. Every other case must hold at least one.
 * @type {Record<string, string>}
 */
const NO_MEMBERS = {};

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
 * The cases one fixture folder contributes: its listed subfolders when it is a container, otherwise itself.
 * @param {string} folder - The fixture folder, relative to the api_tests root.
 * @returns {string[]} The case folders, each relative to the api_tests root.
 */
export function casesOf(folder) {
	const subs = CONTAINERS.get(folder);
	return subs ? subs.map((sub) => `${folder}/${sub}`) : [folder];
}

/**
 * Walk an api tree and collect every object or function member, at every depth. Nothing is skipped silently: a subtree left
 * out, an await refused where the case lists it, are reported through the returned records, and anything else that throws is
 * a failure.
 * @param {object} api - The api.
 * @param {object} root - Where to start.
 * @param {string[]} at - The path of the root.
 * @param {boolean} lazy - Whether to load each node before reading it.
 * @param {object} listings - The case's listings: `excluded` (dotted paths to leave out), `awaitThrows` (dotted path to
 *   allowed code), each relative to the case root.
 * @returns {Promise<{members: Array<{path: string[], node: *, viaGetter: boolean}>, failures: string[], listed: string[]}>} The members, what is wrong with them, and what was listed.
 */
async function walk(api, root, at, lazy, listings = {}) {
	const members = [];
	const failures = [];
	const listed = [];
	const seen = new Set();
	const excluded = listings.excluded ?? new Set();
	const awaitThrows = listings.awaitThrows ?? new Map();
	const visit = async (node, keys, viaGetter, depth) => {
		const rel = keys.join(".").replace(/^mnt\./, "");
		if (excluded.has(rel)) {
			listed.push(`${rel}: left out`);
			return;
		}
		if (depth > MAX_DEPTH || node === null || (typeof node !== "object" && typeof node !== "function")) return;
		if (seen.has(node)) return;
		seen.add(node);
		if (lazy) {
			try {
				await node;
			} catch (error) {
				const allowed = awaitThrows.get(rel);
				const code = error?.code ?? error?.name ?? "threw";
				if (allowed === code) listed.push(`${rel}: await refused with ${code}, as listed`);
				else failures.push(`${rel}: await threw ${code}`);
				return;
			}
		}
		if (keys.length > at.length) {
			const exception = exceptionOf(node);
			if (exception === null) {
				let report;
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
		} catch (error) {
			failures.push(`${keys.join(".")}: keys threw ${error?.code ?? error?.name ?? "threw"}`);
			return;
		}
		if (depth >= MAX_DEPTH && own.length > 0) {
			failures.push(`${keys.join(".")}: depth limit ${MAX_DEPTH} cut ${own.length} children`);
			return;
		}
		for (const key of own) {
			if (keys.length === 0 && ["slothlet", "shutdown", "destroy", "initialize", "zzreader"].includes(key)) continue;
			let descriptor;
			try {
				descriptor = Reflect.getOwnPropertyDescriptor(node, key);
			} catch (error) {
				failures.push(`${keys.join(".")}.${key}: descriptor threw ${error?.code ?? error?.name ?? "threw"}`);
				continue;
			}
			let child;
			try {
				child = node[key];
			} catch (error) {
				failures.push(`${keys.join(".")}.${key}: read threw ${error?.code ?? error?.name ?? "threw"}`);
				continue;
			}
			await visit(child, [...keys, key], viaGetter || (descriptor !== undefined && !("value" in descriptor)), depth + 1);
		}
	};
	await visit(root, at, false, 0);
	return { members, failures, listed };
}

/**
 * Build an api for one case, as the base folder or mounted, with the reader module mounted beside it. A build that is
 * refused is reported, never swallowed: the caller decides against the case's listings.
 * @param {string} dir - The case folder.
 * @param {{mode: string, runtime: string, hook: boolean}} setup - The matrix entry.
 * @param {string} start - `base` or `mount`.
 * @param {object|undefined} permissions - The permissions config.
 * @returns {Promise<{api: object|null, error: Error|undefined}>} The api, or the error the build was refused with.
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
		return { api };
	} catch (error) {
		try {
			await api?.shutdown();
		} catch {
			/* nothing to shut down */
		}
		return { api: null, error };
	}
}

/**
 * How long a teardown may take before the walk reports it hung, in ms.
 *
 * `api.slothlet.shutdown()` never resolves on a lazy build of `api_test_load_apart_attribution`, and even the root
 * `api.shutdown()` hangs there once the case has been walked mounted (files/found/slothlet-shutdown-never-resolves-lazy-load-apart.md).
 * A teardown that does not return within this bound is recorded as a failure line and the run moves on, instead of
 * holding a worker until the row's own timeout.
 */
const TEARDOWN_TIMEOUT_MS = 15000;

/**
 * Shut an api down, bounded: a teardown that does not return in time is recorded as a failure line, never held.
 * The api of a hung teardown stays alive for the rest of the run; measured harmless to later rows.
 * @param {object|undefined} api - The api to shut down.
 * @param {string[]} failures - The row's failure list, appended to.
 * @param {string} label - What the failure line names.
 * @returns {Promise<void>}
 * @example
 * await teardownBounded(api, failures, `${folderCase} (${start})`);
 */
async function teardownBounded(api, failures, label) {
	if (!api) return;
	let timer;
	try {
		const hung = await Promise.race([
			api.shutdown().then(() => false),
			new Promise((resolve) => {
				timer = setTimeout(() => resolve(true), TEARDOWN_TIMEOUT_MS);
			})
		]);
		if (hung) failures.push(`${label}: shutdown hung past ${TEARDOWN_TIMEOUT_MS / 1000}s`);
	} catch (error) {
		failures.push(`${label}: shutdown threw ${error?.code ?? error?.name ?? "threw"}`);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * The walk listings for one case and mode: the subtrees to leave out and the awaits allowed to be refused.
 * @param {string} folderCase - The case folder.
 * @param {string} mode - `eager` or `lazy`.
 * @returns {{excluded: Set<string>, awaitThrows: Map<string, string>}} The listings.
 */
function listingsFor(folderCase, mode) {
	const excludedSet = EXCLUDED_SUBTREES[folderCase]?.[mode];
	const throwsMap = AWAIT_THROWS[folderCase]?.[mode];
	return {
		excluded: excludedSet ? new Set(Object.keys(excludedSet)) : new Set(),
		awaitThrows: throwsMap ? new Map(Object.entries(throwsMap)) : new Map()
	};
}

/**
 * Sample a member list for the operations part: spread evenly over the list, with every member of the lifted-object fixture
 * always included.
 * @param {Array<{path: string[]}>} members - The full member list.
 * @param {string} folderCase - The case folder.
 * @returns {Array<{path: string[]}>} The sample.
 */
function sampleForOperations(members, folderCase) {
	if (members.length <= REFUSAL_CAP) return members;
	const lifted = members.filter(() => folderCase.startsWith("api_test_lifted_objects"));
	const rest = members.filter(() => !folderCase.startsWith("api_test_lifted_objects"));
	const budget = Math.max(REFUSAL_CAP - lifted.length, 0);
	const step = rest.length / budget;
	const sampled = [];
	for (let index = 0; index < budget; index += 1) sampled.push(rest[Math.floor(index * step)]);
	return [...lifted, ...sampled];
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
	// The walk slices the fixture folders by its own part count, not by `all-api-structures`' six: a part here runs about ten
	// minutes, and its part files are its own.
	const all = getAllApiTestFoldersSync();
	const from = Math.floor(((part - 1) * all.length) / MEMBER_WALK_PARTS);
	const to = Math.floor((part * all.length) / MEMBER_WALK_PARTS);
	const folders = all.slice(from, to).flatMap(casesOf);
	const setups = matrix();
	const RULES = { mode: "on", policy: "allow", rules: [{ caller: "zzreader.**", target: "**", effect: "deny" }] };
	const POLICY = { mode: "on", policy: "deny", rules: [] };
	const startedAt = Date.now();
	afterAll(() => {
		console.log(`WALK-PART-RUNTIME part=${part} seconds=${Math.round((Date.now() - startedAt) / 1000)}`);
	});

	/**
	 * Answer one case's build: an api, or the listing the refusal must match.
	 * @param {string} folderCase - The case folder.
	 * @param {{mode: string, name: string, runtime: string, hook: boolean}} setup - The matrix entry.
	 * @param {string} start - `base` or `mount`.
	 * @param {object} permissions - The permissions config.
	 * @param {string} row - The row the answer is for, for the printed lines.
	 * @returns {Promise<{api: object|null, refused: boolean}>} The api, and whether the build was a listed refusal.
	 */
	async function buildOrListed(folderCase, setup, start, permissions, row) {
		const { api, error } = await build(path.join(API_TESTS, folderCase), setup, start, permissions);
		if (api !== null) return { api, refused: false };
		const code = error?.code ?? error?.name ?? null;
		const expected = UNLOADABLE_CODES[folderCase]?.[setup.mode];
		console.log(`WALK-UNLOADABLE ${folderCase}|${setup.name}|${start}|${row}|${code}`);
		expect(expected, `${folderCase} (${setup.mode}) failed to build and is not listed in UNLOADABLE_CODES`).toBeDefined();
		expect(code).toBe(expected);
		return { api: null, refused: true };
	}

	describe.each(setups)("every member of a fixture is a node, and a reader with no rights is refused it > $name", (setup) => {
		describe.each(["base", "mount"])("%s", (start) => {
			it.each(folders)("%s: the members are nodes", { timeout: 300000 }, async (folderCase) => {
				const reason = NOT_WALKABLE[folderCase]?.[setup.mode];
				if (reason) {
					console.log(`WALK-NOT-WALKABLE ${folderCase}|${setup.name}|${start}|members|${reason}`);
					return;
				}
				const started = Date.now();
				const { api, refused } = await buildOrListed(folderCase, setup, start, RULES, "members");
				if (refused) return;
				const failures = [];
				let members;
				const listed = [];
				try {
					const root = start === "base" ? api : api.mnt;
					const walked = await walk(api, root, start === "base" ? [] : ["mnt"], setup.mode === "lazy", listingsFor(folderCase, setup.mode));
					members = walked.members;
					failures.push(...walked.failures);
					listed.push(...walked.listed);
				} finally {
					await teardownBounded(api, failures, `${folderCase} (${setup.name} ${start})`);
				}
				for (const line of listed) console.log(`WALK-LISTED ${folderCase}|${setup.name}|${start}|${line}`);
				for (const line of failures) console.log(`WALK-MEMBER ${folderCase}|${setup.name}|${start}|${line}`);
				expect(failures).toEqual([]);
				if (members.length === 0) {
					const allowed = NO_MEMBERS[folderCase];
					expect(allowed, `${folderCase} (${setup.mode}) walked to no members and is not listed in NO_MEMBERS`).toBeDefined();
					console.log(`WALK-NO-MEMBERS ${folderCase}|${setup.name}|${start}|${allowed}`);
				} else console.log(`WALK-COUNT ${folderCase}|${setup.name}|${start}|members=${members.length}`);
				console.log(`WALK-CASE-TIME ${folderCase}|${setup.name}|${start}|members|${((Date.now() - started) / 1000).toFixed(1)}`);
			});

			describe.each([
				["rules", RULES],
				["policy", POLICY]
			])("%s", (policyName, permissions) => {
				it.each(folders)("%s: a reader refused everything is refused every member", { timeout: 300000 }, async (folderCase) => {
					const reason = NOT_WALKABLE[folderCase]?.[setup.mode];
					if (reason) {
						console.log(`WALK-NOT-WALKABLE ${folderCase}|${setup.name}|${start}|refusal|${reason}`);
						return;
					}
					const started = Date.now();
					const { api, refused } = await buildOrListed(folderCase, setup, start, permissions, "refusal");
					if (refused) return;
					const writerBuild = await buildOrListed(folderCase, setup, start, permissions, "refusal");
					const writer = writerBuild.api;
					const failures = [];
					const listed = [];
					let members;
					let writeMembers;
					try {
						const root = start === "base" ? api : api.mnt;
						const listings = listingsFor(folderCase, setup.mode);
						const walked = await walk(api, root, start === "base" ? [] : ["mnt"], setup.mode === "lazy", listings);
						members = walked.members;
						failures.push(...walked.failures);
						listed.push(...walked.listed);
						const writeWalk = writer
							? await walk(writer, start === "base" ? writer : writer.mnt, start === "base" ? [] : ["mnt"], setup.mode === "lazy", listings)
							: { members: [], failures: [] };
						writeMembers = writeWalk.members;
						failures.push(...writeWalk.failures.map((line) => `writer|${line}`));
						const ask = async (target, member, key, op) => {
							try {
								return await target.zzreader.reader.run(member.node, key, op);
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
						const sample = sampleForOperations(members, folderCase);
						const writeSample = sampleForOperations(writeMembers, folderCase);
						console.log(
							`WALK-REFUSAL-SAMPLE ${folderCase}|${setup.name}|${start}|${policyName}|members=${members.length}+${writeMembers.length}|sampled=${sample.length}+${writeSample.length}`
						);
						for (const member of sample) {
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
						for (const member of writeSample) {
							const label = `${member.path.join(".")}${member.viaGetter ? " [below a getter]" : ""}`;
							const key = keysOf(member.node)[0] ?? "x";
							for (const op of ["write", "define", "delete"]) {
								const answer = await ask(writer, member, key, op);
								if (answer?.error === undefined || !REFUSED.test(answer.error)) failures.push(`${label}|${op}|${key}|${shown(answer)}`);
							}
						}
					} finally {
						await teardownBounded(api, failures, `${folderCase} (${setup.name} ${start})`);
						await teardownBounded(writer, failures, `${folderCase} writer (${setup.name} ${start})`);
					}
					for (const line of listed) console.log(`WALK-LISTED ${folderCase}|${setup.name}|${start}|${policyName}|${line}`);
					for (const line of failures) console.log(`WALK-REFUSAL ${folderCase}|${setup.name}|${start}|${policyName}|${line}`);
					expect(failures).toEqual([]);
					console.log(`WALK-CASE-TIME ${folderCase}|${setup.name}|${start}|${policyName}|${((Date.now() - started) / 1000).toFixed(1)}`);
				});
			});
		});
	});
}
