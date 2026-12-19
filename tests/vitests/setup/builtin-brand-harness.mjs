/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/builtin-brand-harness.mjs
 *	@Date: 2026-11-30T21:18:34-08:00 (1796102314)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:35:20-08:00 (1796142920)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared harness for the built-in brand behaviour suites (`tests/vitests/suites/builtins/builtin-brand-*`).
 *
 * @description
 * Fixture `api_tests/api_test_builtin_brand/`: `owner` exports one value of every covered built-in kind, `reader`
 * runs brand calls on them with no write rule, `writer` with a write rule for the owner's subtree. Each family's rows
 * come from its prototype on the running Node (`rowsOf` in the fixture's `lib/brand-rows.mjs`): every own member the
 * language refuses on a Proxy over a real instance, or answers without consulting it.
 *
 * Per row and route, the brand call (`Map.prototype.get.call(node, …)`) is run next to the same operation through the
 * node's own member path (`node.get(…)`), each from the same starting state, and compared with:
 * - the member path: the same answer, or the same refusal with the same error;
 * - the plain twin (the row run on a fresh value made by the same table, no slothlet): for every read, and for writes
 *   by a caller who may write (the host, the writer, anyone with permissions off);
 * - the owner's value: unchanged after a write by a caller who may not write (on a handed value and on a member of a
 *   frozen object, a reader's write follows the member path instead: see `FOLLOWS_MEMBER_PATH`);
 * - the callbacks the row passes: never called with the owner's raw object unless the caller holds it itself.
 * Inside a run, a write is checked against the member path only: a run keeps its writes apart from the owner's value.
 *
 * Routes: the host on the node (`api.owner.<kind>`), the writer and the reader through `self`, the reader on a value the
 * owner hands over from a call, the reader on a member of a frozen object of the owner's (the stand-in a closed object
 * holds), and the reader inside an `api.slothlet.context.run()`.
 * Matrix: eager/lazy × async/live × permissions off / on with precise attribution / on with fast attribution.
 *
 * Contract assumptions (design 981-design-v4.md; CONTRACTS.md not published when written): nothing from the registry
 * is read here; the suites observe built-in behaviour only.
 * @module tests/vitests/setup/builtin-brand-harness
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { enableOffByDefaultHostsForTests } from "#helpers/builtins-join";
import { REPO_ROOT } from "./fixture-packages.mjs";

/** The fixture. */
export const BRAND_FIXTURE = path.join(REPO_ROOT, "api_tests", "api_test_builtin_brand");

/** The fixture's plain-JS row tables, imported as a plain module: the twin. */
export const rowsModule = () => import(pathToFileURL(path.join(BRAND_FIXTURE, "lib", "brand-rows.mjs")).href);

/** The fixture's construction rows, imported as a plain module: the twin. */
export const constructsModule = () => import(pathToFileURL(path.join(BRAND_FIXTURE, "lib", "constructs.mjs")).href);

/** Grants the writer every write in the owner's subtree. */
const WRITER_RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" }
];

/** Permission settings of the matrix. `on`: a caller without a write rule is held to reads. */
export const PERMISSIONS = [
	{ name: "permissions off", permissions: null, on: false },
	{ name: "on, precise", permissions: { policy: "allow", caller: { attribution: "precise" }, rules: WRITER_RULES }, on: true },
	{ name: "on, fast", permissions: { policy: "allow", caller: { attribution: "fast" }, rules: WRITER_RULES }, on: true }
];

/** The full matrix. */
export const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		PERMISSIONS.map((entry) => ({ mode, runtime, ...entry, label: `${mode} / ${runtime} / ${entry.name}` }))
	)
);

/**
 * Build an instance with the owner, reader, writer and the counted lazy owner each mounted with `api.add`.
 * @param {object} config - A {@link CONFIGS} entry.
 * @returns {Promise<object>} The api.
 */
export async function loadBrandInstance(config) {
	const api = await slothlet({
		base: path.join(BRAND_FIXTURE, "base"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(config.permissions ? { permissions: config.permissions } : {})
	});
	for (const name of ["owner", "reader", "writer", "lazyowner"])
		await api.slothlet.api.add(name, path.join(BRAND_FIXTURE, name), { id: name });
	return api;
}

/**
 * Turn the registry's `Object.prototype.toString` wrapper on or off from the next install cycle. slothlet ships it off
 * (it changes the engine's error text for every object in the process); the suites that check the wrapped answers turn
 * it on before their first instance and off after their last one shuts down.
 * @param {boolean} on - Whether the wrapper installs.
 * @returns {void}
 */
export function setObjectToStringWrap(on) {
	enableOffByDefaultHostsForTests(on ? ["Object.prototype"] : []);
}

/** Routes: who calls, and how they reach the value. */
export const ROUTES = [
	{ name: "host on the node", who: "host" },
	{ name: "writer through self", who: "writer", route: "self" },
	{ name: "reader through self", who: "reader", route: "self" },
	{ name: "reader on a handed value", who: "reader", route: "handed" },
	{ name: "reader on a member of a frozen object", who: "reader", route: "frozen" },
	{ name: "reader inside a run", who: "reader", route: "self", run: true }
];

/**
 * Run one row on one route.
 * @param {object} api - The api.
 * @param {object} rows - The fixture's row module (for the host route).
 * @param {object} row - The row.
 * @param {object} route - A {@link ROUTES} entry.
 * @returns {Promise<object>} `{ member, memberState, brand, brandState, callbackRaw, holdsRaw, asIs }` (the last
 *   two on the reader routes only).
 */
export async function runRoute(api, rows, row, route) {
	if (route.who !== "host") {
		if (!route.run) return await api[route.who].brand(row, route.route);
		// Each half in a run of its own: a run keeps the copy it wrote to until it ends.
		// A run reads the instance as it was when the run started, so reset from the host
		// before each run opens; a reset made by the owner inside the run isn't seen by it.
		await api.owner.reset(row.kind);
		const member = await api.slothlet.context.run({ brandRow: row.id }, () => api[route.who].brand(row, route.route, "member"));
		await api.owner.reset(row.kind);
		const brand = await api.slothlet.context.run({ brandRow: row.id }, () => api[route.who].brand(row, route.route, "brand"));
		return { ...member, ...brand };
	}
	await api.owner.reset(row.kind);
	const member = await rows.outcome(() => rows.memberCall(row, api.owner[row.kind]));
	const memberState = await api.owner.state(row.kind);
	await api.owner.reset(row.kind);
	rows.takeCallbackSeen();
	const target = api.owner[row.kind];
	const brand = await rows.outcome(() => rows.brandCall(row, target));
	const callbackRaw = rows.rawCount(rows.takeCallbackSeen().filter((value) => value !== target));
	const brandState = await api.owner.state(row.kind);
	return { member, memberState, brand, brandState, callbackRaw, holdsProxy: rows.isProxyValue(target) };
}

/**
 * Routes on which a reader's write follows the node's own member path rather than a fixed refusal: a value the owner
 * hands over from a call (a date, regular expression, buffer, typed array, `DataView` or boxed primitive with no member
 * of its own beyond its kind's is passed on as it is), and a member of the owner's frozen object (the language makes a
 * frozen object's non-configurable data property answer its own value through any Proxy, so the reader holds the
 * owner's object itself there). The brand call answers as the member path does on both (B4.3).
 * @type {ReadonlySet<string>}
 */
const FOLLOWS_MEMBER_PATH = new Set(["handed", "frozen"]);

/**
 * Check one row's outcome on one route.
 * @param {object} result - From {@link runRoute}.
 * @param {object} twin - The plain twin's `{ brand, state, initial }`.
 * @param {object} row - The row.
 * @param {object} route - The route.
 * @param {object} config - The matrix entry.
 * @param {boolean} skipState - The row ran on a fresh value, not the owner's (detaching members).
 * @returns {void}
 */
export function checkRow(result, twin, row, route, config, skipState) {
	const mayWrite = !config.on || route.who !== "reader";
	if (row.call !== "arg0") {
		// Same answer, or the same refusal with the same error, as the node's own member path.
		expect(result.brand).toEqual(result.member);
		if (!skipState) expect(result.brandState).toEqual(result.memberState);
	}
	if (route.run && row.access === "write") {
		// A run keeps its writes apart from the owner's value (copies on write); only the member path decides.
	} else if (row.access === "read" || mayWrite) {
		// `Object.prototype.toString` is the language's own by default (#981 D4): a caller holding a node or a view gets
		// what it answers for a Proxy, one holding a real object (the owner's, or a run's copy) the plain answer. With the
		// registry's wrapper turned on (`config.objectToStringWrap`), every caller gets the plain answer.
		const proxyAnswer = twin.proxyBrand !== undefined && result.holdsProxy && !config.objectToStringWrap;
		expect(result.brand).toEqual(proxyAnswer ? twin.proxyBrand : twin.brand);
		if (!skipState) expect(result.brandState).toEqual(twin.state);
	} else if (FOLLOWS_MEMBER_PATH.has(route.route)) {
		// A reader's write on these two routes is decided as the node's own member path decides it: when the member path
		// carries the write out, the brand call answers as the plain twin; when it refuses, the brand call refuses too.
		if (result.member.threw) {
			expect(result.brand.threw).toBeTruthy();
			expect(result.brand.code).toBeTruthy();
			if (row.call === "arg0") expect(result.brand).toEqual(result.member);
			if (!skipState) expect(result.brandState).toEqual(twin.initial);
		} else {
			expect(result.brand).toEqual(twin.brand);
			if (!skipState) expect(result.brandState).toEqual(twin.state);
		}
	} else {
		expect(result.brand.threw).toBeTruthy();
		expect(result.brand.code).toBeTruthy();
		// An argument-0 static's member path is an element write at the same index: the same refusal.
		if (row.call === "arg0") expect(result.brand).toEqual(result.member);
		if (!skipState) expect(result.brandState).toEqual(twin.initial);
	}
	expect(result.callbackRaw).toBe(0);
}

/**
 * Declare one family suite: every row of every entry of `SUITES[name]`, on every route, across the matrix.
 * @param {string} name - A key of the fixture's `SUITES`.
 * @param {object} rows - The fixture's row module, already imported.
 * @param {object} [options] - `{ configs }` to narrow the matrix, `filter` to keep only some rows, `objectToStringWrap`
 *   to run with the registry's `Object.prototype.toString` wrapper turned on (see {@link setObjectToStringWrap}).
 * @returns {void}
 */
export function familySuite(name, rows, options = {}) {
	const entries = rows.SUITES[name];
	const wrap = options.objectToStringWrap === true;
	const all = entries.flatMap((entry) => rows.rowsOf(entry)).filter(options.filter ?? (() => true));
	const twins = new Map();

	beforeAll(async () => {
		for (const row of all) twins.set(row.id, await rows.twinOf(row));
	});

	it(`finds rows for every entry of the ${name} suite on this Node`, () => {
		for (const entry of entries) {
			// A Node without the entry's own members has nothing to classify (the Uint8Array base64/hex pair needs
			// Node 26); a Node that has them but yields no rows is a classification change and still fails here.
			if (!rows.hasClassifiableMembers(entry)) continue;
			expect(
				all.some((row) => row.family === entry.family),
				entry.label
			).toBe(true);
		}
	});

	const configs = (options.configs ?? CONFIGS).map((config) => (wrap ? { ...config, objectToStringWrap: true } : config));
	const title = wrap
		? `built-in brand calls, ${name}, Object.prototype.toString wrapped > $label`
		: `built-in brand calls, ${name} > $label`;
	describe.each(configs)(title, (config) => {
		let api;

		beforeAll(async () => {
			if (wrap) setObjectToStringWrap(true);
			api = await loadBrandInstance(config);
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
			if (wrap) setObjectToStringWrap(false);
		});

		it(`has the registry's Object.prototype.toString wrapper ${wrap ? "installed" : "left off"}`, () => {
			expect(globalThis[Symbol.for("cldmv.slothlet.builtins")].isWrapper(Object.prototype.toString)).toBe(wrap);
		});

		describe.each(ROUTES)("$name", (route) => {
			const routeRows = all.filter((row) => route.route === "handed" || !rows.NODE_ROUTE_SKIPS[`${row.label}.${row.name}`]);
			it.each(routeRows.map((row) => [row.id, row]))("%s", async (_id, row) => {
				const result = await runRoute(api, rows, row, route);
				const skipState = route.route === "handed" && Boolean(rows.NODE_ROUTE_SKIPS[`${row.label}.${row.name}`]);
				checkRow(result, twins.get(row.id), row, route, config, skipState);
			});
		});
	});
}

/**
 * Whether the recording function was called by the owner's own code on its own object (its `reset` and `state`, which
 * the reader routes call around the brand call): plain JavaScript hands the owner's object to those functions too, so
 * only the other calls are recorded.
 * @returns {boolean} True when an owner file is on the stack.
 */
function byOwner() {
	// The recording functions may stand on String.prototype itself: read the stack with the natives taken at load, and
	// answer false while a check is already running.
	if (checkingOwner) return false;
	checkingOwner = true;
	try {
		const stack = Reflect.get(new NativeError(), "stack");
		return typeof stack === "string" && Reflect.apply(stringIncludes, stack, ["/owner/owner.mjs"]);
	} finally {
		checkingOwner = false;
	}
}

/** The natives {@link byOwner} reads with, taken before any recording function is put in place. */
const NativeError = Error;
const stringIncludes = String.prototype.includes;
let checkingOwner = false;

/**
 * Put a recording function in place of every own method and getter of `host`, each calling what it replaced. Calls
 * the owner's own code makes on its own object are not recorded (see {@link byOwner}).
 * @param {object} host - A prototype or namespace.
 * @param {Array<*>} seen - Receives every receiver and argument.
 * @returns {() => void} Puts every replaced descriptor back.
 */
export function recordMembers(host, seen) {
	const restore = [];
	for (const key of Reflect.ownKeys(host)) {
		if (key === "constructor") continue;
		const previous = Reflect.getOwnPropertyDescriptor(host, key);
		if (!previous.configurable) continue;
		if (typeof previous.value === "function") {
			const fn = previous.value;
			Reflect.defineProperty(host, key, {
				...previous,
				value: {
					[fn.name](...args) {
						if (!byOwner()) seen.push(this, ...args);
						return Reflect.apply(fn, this, args);
					}
				}[fn.name]
			});
		} else if (typeof previous.get === "function") {
			const get = previous.get;
			Reflect.defineProperty(host, key, {
				...previous,
				get() {
					if (!byOwner()) seen.push(this);
					return Reflect.apply(get, this, []);
				}
			});
		} else continue;
		restore.push(() => Reflect.defineProperty(host, key, previous));
	}
	return () => {
		for (const undo of restore.reverse()) undo();
	};
}

/** The configs the raw-route suites run: permissions on, both attributions, every mode and runtime. */
export const RAW_CONFIGS = CONFIGS.filter((config) => config.on);

/**
 * Declare the raw-route suite for some families: with the host's recording functions on every member of each row's
 * family, every reader route of every row answers as {@link checkRow} requires, and no recording function and no
 * callback ever receives one of the owner's raw objects.
 * @param {string[]} names - Keys of the fixture's `SUITES`.
 * @param {object} rows - The fixture's row module.
 * @returns {void}
 */
export function rawRoutesSuite(names, rows) {
	const all = names.flatMap((name) => rows.SUITES[name].flatMap((entry) => rows.rowsOf(entry).map((row) => ({ ...row, entry }))));
	const twins = new Map();

	beforeAll(async () => {
		for (const row of all) twins.set(row.id, await rows.twinOf(row));
	});

	describe.each(RAW_CONFIGS)(`raw objects never reach a function on the prototype, ${names.join(", ")} > $label`, (config) => {
		let api;

		beforeAll(async () => {
			api = await loadBrandInstance(config);
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		describe.each(ROUTES.filter((route) => route.who === "reader"))("$name", (route) => {
			const routeRows = all.filter((row) => route.route === "handed" || !rows.NODE_ROUTE_SKIPS[`${row.label}.${row.name}`]);
			it.each(routeRows.map(({ entry, ...row }) => [row.id, row, entry]))("%s", async (_id, row, entry) => {
				const seen = [];
				const host = entry.family === "Classifiers" ? ArrayBuffer : entry.host();
				const restore = recordMembers(host, seen);
				let result;
				try {
					result = await runRoute(api, rows, row, route);
				} finally {
					restore();
				}
				// Where the reader holds the owner's object itself, its own calls on it are the reader's, as in plain JavaScript,
				// and are not counted: a member of a frozen object (see FOLLOWS_MEMBER_PATH), and a value of a kind slothlet
				// passes from one module to another as it is (`asIs`: a date, buffer, boxed primitive and the like with no
				// member of its own). Any other route on which the reader holds the owner's object is counted.
				const ownObject = result.holdsRaw && (route.route === "frozen" || result.asIs);
				if (!ownObject) expect(rows.rawCount(seen)).toBe(0);
				const skipState = route.route === "handed" && Boolean(rows.NODE_ROUTE_SKIPS[`${row.label}.${row.name}`]);
				checkRow(result, twins.get(row.id), row, route, config, skipState);
			});
		});
	});
}
