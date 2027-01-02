/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-handed-node-held.test.vitest.mjs
 *	@Date: 2026-12-19T13:23:24-08:00 (1797715404)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:53:08-08:00 (1797720788)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An api node a file's top level reads as the file loads is held to the file (docs/PERMISSIONS.md,
 * "File-level code has its own permission path"; #1716): handing it over and storing it is allowed, as in plain
 * JavaScript, and a call made through it later, whoever makes it, is decided for the file's module path as well. The
 * node is held however it is kept: handed directly, as the receiver, in a plain object or array (frozen or not, as a
 * fixed member, nested past `permissions.search`), in a class instance, a Proxy, a function's member, a promise, a Map
 * or a Set, and as a namespace node the host froze; read twice it is the same value. A function the file's top level
 * kept is the file's code: called later by the host or a leaf, before or after a full reload, it is decided for the
 * file's module path. Both runtimes, eager and lazy, with no rule and under a deny rule on the file's module path.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"), `relay.mjs` (`run(box)` calls
 * `box.fn()`, `call(fn)` calls `fn()`) and `store.mjs`, whose `keep(value)` stores what it is handed and returns its
 * `typeof`, whose `keepThis()` stores its receiver the same way, whose `keepBoth(a, b)` stores both and returns
 * `a === b`, and whose `fire(...keys)` reads the stored value down `keys` and calls what it finds (`fireDescribed`
 * calls the last member's described value; `firePromise`, `fireMap` and `fireSet` read it out of a container). A module
 * mounted at `mnt` holds `q/w.mjs`, whose module path is `mnt.q.w`; its top level hands `secret.get` to `store` through
 * the host's api (kept on a global) and logs what `keep` returned. The host then calls `store.fire`. Every step is
 * awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-handed-node-held
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-handed-node-held");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletHandedNodeHeldLog";
const HOST = "__slothletHandedNodeHeldHost";
const KEPT = "__slothletHandedNodeHeldKept";
const DENY = [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }];

const STORE = [
	`let held;`,
	`export function keep(value) {`,
	`\theld = value;`,
	`\treturn typeof value;`,
	`}`,
	`export function keepThis() {`,
	`\theld = this;`,
	`\treturn typeof this;`,
	`}`,
	`export function keepBoth(a, b) {`,
	`\theld = [a, b];`,
	`\treturn a === b;`,
	`}`,
	`export function same(a, b) {`,
	`\treturn held[a] === held[b];`,
	`}`,
	`function walk(keys) {`,
	`\tlet found = held;`,
	`\tfor (const key of keys) found = found[key];`,
	`\treturn found;`,
	`}`,
	`export function fire(...keys) {`,
	`\treturn walk(keys)();`,
	`}`,
	`export function fireDescribed(...keys) {`,
	`\tconst last = keys.pop();`,
	`\treturn Object.getOwnPropertyDescriptor(walk(keys), last).value();`,
	`}`,
	`export function described(...keys) {`,
	`\tconst last = keys.pop();`,
	`\tconst { value, ...rest } = Object.getOwnPropertyDescriptor(walk(keys), last);`,
	`\treturn { ...rest, type: typeof value };`,
	`}`,
	`export function frozen(...keys) {`,
	`\treturn Object.isFrozen(walk(keys));`,
	`}`,
	`export async function firePromise() {`,
	`\treturn (await held)();`,
	`}`,
	`export function fireMap(key) {`,
	`\treturn held.get(key)();`,
	`}`,
	`export function fireSet() {`,
	`\treturn [...held][0]();`,
	`}`,
	`export function run(fn) {`,
	`\treturn fn();`,
	`}`,
	``
].join("\n");

/**
 * Builds the source of `q/w.mjs`: its top level runs `line`, which sets `answer`, then logs it.
 * @param {string} line - The top-level line.
 * @returns {string} The file's source.
 */
function topLevel(line) {
	return [
		`const H = globalThis.${HOST};`,
		`let answer;`,
		`try {`,
		`\t${line}`,
		`} catch (error) {`,
		`\tanswer = \`\${error?.code ?? String(error)}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`;`,
		`}`,
		`globalThis.${LOG}.push(answer);`,
		`export function f() {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");
}

/**
 * What a call answered: its value, or the error's code and the caller it names.
 * @param {function(): Promise<*>} call - The call.
 * @returns {Promise<string>} The answer.
 */
async function answerOf(call) {
	try {
		return await call();
	} catch (error) {
		return `${error?.code ?? String(error)}:${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}`;
	}
}

const shapes = [
	{ name: "handed directly", line: `answer = await H.store.keep(H.secret.get);`, kept: "function", keys: [] },
	{ name: "boxed in an object", line: `answer = await H.store.keep({ fn: H.secret.get });`, kept: "object", keys: ["fn"] },
	{
		name: "boxed in a frozen object",
		line: `answer = await H.store.keep(Object.freeze({ fn: H.secret.get }));`,
		kept: "object",
		keys: ["fn"]
	},
	{
		name: "as a fixed member of an object",
		line: `const box = {};\n\tObject.defineProperty(box, "fn", { value: H.secret.get, enumerable: true });\n\tanswer = await H.store.keep(box);`,
		kept: "object",
		keys: ["fn"]
	},
	{ name: "as an array element", line: `answer = await H.store.keep([0, H.secret.get]);`, kept: "object", keys: ["1"] },
	{ name: "in a frozen array", line: `answer = await H.store.keep(Object.freeze([0, H.secret.get]));`, kept: "object", keys: ["1"] },
	{ name: "nested two levels deep", line: `answer = await H.store.keep({ a: { b: H.secret.get } });`, kept: "object", keys: ["a", "b"] },
	{
		name: "nested deeper than permissions.search reaches",
		line: `answer = await H.store.keep({ a: { b: { c: { d: { e: { fn: H.secret.get } } } } } });`,
		kept: "object",
		keys: ["a", "b", "c", "d", "e", "fn"]
	},
	{
		name: "in a class instance",
		line: `answer = await H.store.keep(new (class Box {\n\t\tconstructor(fn) {\n\t\t\tthis.fn = fn;\n\t\t}\n\t})(H.secret.get));`,
		kept: "object",
		keys: ["fn"]
	},
	{ name: "in a Proxy", line: `answer = await H.store.keep(new Proxy({ fn: H.secret.get }, {}));`, kept: "object", keys: ["fn"] },
	{
		name: "as a member of a function",
		line: `answer = await H.store.keep(Object.assign(function box() {}, { fn: H.secret.get }));`,
		kept: "function",
		keys: ["fn"]
	},
	{ name: "as the receiver", line: `answer = await H.store.keepThis.call(H.secret.get);`, kept: "function", keys: [] },
	{ name: "as its folder's node", line: `answer = await H.store.keep({ folder: H.secret });`, kept: "object", keys: ["folder", "get"] }
];

// Containers a later call reads the node out of through their own methods.
const containers = [
	{ name: "a promise", line: `answer = await H.store.keep(Promise.resolve(H.secret.get));`, fire: (api) => api.store.firePromise() },
	{ name: "a Map", line: `answer = await H.store.keep(new Map([["fn", H.secret.get]]));`, fire: (api) => api.store.fireMap("fn") },
	{ name: "a Set", line: `answer = await H.store.keep(new Set([H.secret.get]));`, fire: (api) => api.store.fireSet() }
];

const sets = [
	{ name: "no rule", rules: [], fired: "S" },
	{ name: "a deny rule on the file's module path", rules: DENY, fired: "PERMISSION_DENIED:mnt.q.w" }
];

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

describe.each(rows)("an api node a file's top level hands over as it loads > $runtime / $mode", ({ runtime, mode }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(path.join(BASE, "store.mjs"), STORE);
		globalThis[LOG] = [];
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[LOG];
		delete globalThis[KEPT];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes `q/w.mjs`, builds the instance with the rules, mounts the module at `mnt` and loads the file.
	 * @param {string} source - The file's source.
	 * @param {object[]} rules - The permission rules.
	 * @param {{freeze?: boolean}} [options] - `freeze`: the host freezes `api.secret` before the module is mounted.
	 * @returns {Promise<void>}
	 */
	async function build(source, rules, { freeze = false } = {}) {
		writeFileSync(FILE, source);
		writeFileSync(
			path.join(BASE, "relay.mjs"),
			`export function run(box) {\n\treturn box.fn();\n}\nexport function call(fn) {\n\treturn fn();\n}\n`
		);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
		globalThis[HOST] = api;
		if (freeze) {
			expect(await api.secret.get()).toBe("S");
			Object.freeze(api.secret);
			expect(Object.isFrozen(api.secret)).toBe(true);
		}
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
		expect(await api.mnt.q.w.f()).toBe(true);
	}

	describe.each(shapes)("$name", ({ line, kept, keys }) => {
		it.each(sets)("is stored, and a later call through it is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			expect(globalThis[LOG]).toEqual([kept]);
			expect(await answerOf(() => api.store.fire(...keys))).toBe(fired);
		});

		it.each(sets)("stored and never called, is allowed, $name", async ({ rules }) => {
			await build(topLevel(line), rules);
			expect(globalThis[LOG]).toEqual([kept]);
			expect(await api.secret.get()).toBe("S");
		});

		if (keys.length) {
			it.each(sets)("a call through the member's description is decided for the file, $name", async ({ rules, fired }) => {
				await build(topLevel(line), rules);
				expect(await answerOf(() => api.store.fireDescribed(...keys))).toBe(fired);
			});
		}
	});

	describe.each(containers)("in $name", ({ line, fire }) => {
		it.each(sets)("is stored, and a later call through it is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			expect(globalThis[LOG]).toEqual(["object"]);
			expect(await answerOf(() => fire(api))).toBe(fired);
		});
	});

	// A fixed member describes as plain JS describes it, with the node's view as its value.
	it.each(sets)("a fixed member keeps its description, $name", async ({ rules }) => {
		await build(
			topLevel(
				`const box = {};\n\tObject.defineProperty(box, "fn", { value: H.secret.get, enumerable: true });\n\tanswer = await H.store.keep(box);`
			),
			rules
		);
		const twin = {};
		Object.defineProperty(twin, "fn", { value() {}, enumerable: true });
		const { value, ...rest } = Object.getOwnPropertyDescriptor(twin, "fn");
		expect(await api.store.described("fn")).toEqual({ ...rest, type: typeof value });
		expect(await api.store.frozen()).toBe(Object.isFrozen(twin));
	});

	// A namespace node the host froze, as plain JS lets it, holds its members fixed: they are held all the same.
	describe.each([
		{ name: "handed directly", line: `answer = await H.store.keep(H.secret);`, keys: ["get"] },
		{ name: "boxed in an object", line: `answer = await H.store.keep({ folder: H.secret });`, keys: ["folder", "get"] }
	])("a namespace node the host froze, $name", ({ line, keys }) => {
		it.each(sets)("a later call through its member is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules, { freeze: true });
			expect(await answerOf(() => api.store.fire(...keys))).toBe(fired);
			expect(await answerOf(() => api.store.fireDescribed(...keys))).toBe(fired);
		});

		it.each(sets)("stays frozen, as plain JS keeps it, $name", async ({ rules }) => {
			await build(topLevel(line), rules, { freeze: true });
			const twin = Object.freeze({ get() {} });
			expect(await api.store.frozen(...keys.slice(0, -1))).toBe(Object.isFrozen(twin));
			const { value, ...rest } = Object.getOwnPropertyDescriptor(twin, "get");
			expect(await api.store.described(...keys)).toEqual({ ...rest, type: typeof value });
			expect(await api.secret.get()).toBe("S");
		});
	});

	// The same node read twice is the same value, as in plain JS, in code the file's top level runs and in code it hands
	// a leaf's call.
	describe.each([
		{ name: "in code the file's top level runs", wrap: (code) => `await (async () => {\n\t\t${code}\n\t})()` },
		{ name: "in code the file hands a leaf's call", wrap: (code) => `await H.relay.call(async () => {\n\t\t${code}\n\t})` }
	])("identity, $name", ({ wrap }) => {
		it.each(sets)("a node read once and handed over twice is the same value, $name", async ({ rules }) => {
			await build(topLevel(`answer = ${wrap(`const f = H.secret.get;\n\t\treturn H.store.keepBoth(f, f);`)};`), rules);
			const twin = () => {};
			expect(globalThis[LOG]).toEqual([twin === twin]);
		});

		it.each(sets)("a node read twice into one object is the same value, $name", async ({ rules, fired }) => {
			await build(topLevel(`answer = ${wrap(`return H.store.keep({ a: H.secret.get, b: H.secret.get });`)};`), rules);
			const fn = () => {};
			const twin = { a: fn, b: fn };
			expect(await api.store.same("a", "b")).toBe(twin.a === twin.b);
			expect(await answerOf(() => api.store.fire("a"))).toBe(fired);
		});
	});

	it.each(sets)("a call a leaf makes through it at once is decided for the file, $name", async ({ rules, fired }) => {
		await build(topLevel(`answer = await H.relay.run({ fn: H.secret.get });`), rules);
		expect(globalThis[LOG]).toEqual([fired]);
	});

	it.each(sets)("only the node the file handed over is held, not the host's own, $name", async ({ rules, fired }) => {
		await build(topLevel(`answer = await H.store.keep({ fn: H.secret.get });`), rules);
		expect(await answerOf(() => api.store.fire("fn"))).toBe(fired);
		expect(await api.secret.get()).toBe("S");
	});

	// A function the file's top level kept is the file's code: called later by the host, or by a leaf the host hands it
	// to, its call is decided for the file's module path (docs/PERMISSIONS.md, "Code a module hands out runs as its
	// definer").
	it.each(sets)(
		"a function the top level kept, called later by the host or a leaf, is decided for the file, $name",
		async ({ rules, fired }) => {
			await build(topLevel(`globalThis.${KEPT} ??= () => H.secret.get();\n\tanswer = await globalThis.${KEPT}();`), rules);
			expect(globalThis[LOG]).toEqual([fired]);
			const kept = globalThis[KEPT];
			expect(await answerOf(() => kept())).toBe(fired);
			expect(await answerOf(() => api.store.run(kept))).toBe(fired);
		}
	);

	// After a full reload the instance keeps its standing and its files load again: a function the first load kept on a
	// global is code of the file the reload replaced, and acts with its definer's standing (docs/PERMISSIONS.md, "A
	// reload() ... keeps the same instance"), whether the file's next load calls it, the host does, or a leaf.
	it.each(sets)("after a full reload, a function the first load kept is decided for the file, $name", async ({ rules, fired }) => {
		await build(topLevel(`globalThis.${KEPT} ??= () => H.secret.get();\n\tanswer = await globalThis.${KEPT}();`), rules);
		expect(globalThis[LOG]).toEqual([fired]);
		const kept = globalThis[KEPT];
		await api.slothlet.reload();
		globalThis[HOST] = api;
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toEqual([fired, fired]);
		expect(await answerOf(() => kept())).toBe(fired);
		expect(await answerOf(() => api.store.run(kept))).toBe(fired);
	});
});
