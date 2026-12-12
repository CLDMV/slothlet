/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/namespace-brand-routes.test.vitest.mjs
 *	@Date: 2026-11-30T23:53:04-08:00 (1796111584)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:07:37-08:00 (1797052057)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A brand call on a framework-namespace member that is a `Map` is held to the namespace's own rules: the
 * read gate of its path, the built-in write rules for a call that changes it, and what comes back (a result, a value a
 * callback is handed, what an iterator yields) handed out as the namespace hands out a member.
 *
 * @description
 * The namespace holds the host's `reference` object at `slothlet.diag.reference`. A module reaches its `store` (a
 * `Map`) two ways: through `self.slothlet` (a view of the namespace for that module), and through the namespace the
 * host handed it as an argument (the host's route proxies). Each brand call is compared with what the same use of the
 * member path gives: a read where the module may read the path, a refusal where it may not, and a refusal of every
 * change, whatever the call reaches through.
 *
 * The registry's wrappers are installed for the suite (`acquire()`), as they are while an instance is up.
 * @module tests/vitests/suites/builtins/namespace-brand-routes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", `namespace-brand-routes-${process.pid}`);
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

let token;
beforeAll(() => {
	token = globalThis[REGISTRY].acquire();
	rmSync(ROOT, { recursive: true, force: true });
	write("api/base/base.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	write("reader/reader.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const attempt = (fn) => {",
		"\ttry {",
		"\t\treturn { value: fn() };",
		"\t} catch (error) {",
		"\t\treturn { error: error.code ?? error.name };",
		"\t}",
		"};",
		'const sizeOf = Object.getOwnPropertyDescriptor(Map.prototype, "size").get;',
		"function probe(store) {",
		"\tconst out = {};",
		'\tout.get = attempt(() => Map.prototype.get.call(store, "k"));',
		"\tout.size = attempt(() => Reflect.apply(sizeOf, store, []));",
		'\tout.set = attempt(() => Map.prototype.set.call(store, "added", 1) === store);',
		'\tout.delete = attempt(() => Map.prototype.delete.call(store, "k"));',
		"\tout.clear = attempt(() => Map.prototype.clear.call(store));",
		'\tconst held = attempt(() => Map.prototype.get.call(store, "obj"));',
		"\tout.heldChange = held.error ? held : attempt(() => {",
		"\t\theld.value.n = 2;",
		"\t\treturn held.value.n;",
		"\t});",
		"\tlet seen = null;",
		"\tout.forEach = attempt(() => Map.prototype.forEach.call(store, (value, key, map) => {",
		'\t\tif (key === "obj") seen = { value, map };',
		"\t}));",
		"\tout.forEachMap = seen ? seen.map === store : null;",
		"\tout.forEachChange = seen ? attempt(() => {",
		"\t\tseen.value.n = 3;",
		"\t\treturn seen.value.n;",
		"\t}) : null;",
		"\tout.entriesChange = attempt(() => {",
		"\t\tfor (const [key, value] of Map.prototype.entries.call(store)) {",
		'\t\t\tif (key === "obj") value.n = 4;',
		"\t\t}",
		"\t\treturn true;",
		"\t});",
		"\treturn out;",
		"}",
		"export function viaSelf() {",
		"\tconst store = attempt(() => self.slothlet.diag.reference.store);",
		"\treturn store.error ? { reach: store.error } : probe(store.value);",
		"}",
		"export function viaHanded(reference) {",
		"\tconst store = attempt(() => reference.store);",
		"\treturn store.error ? { reach: store.error } : probe(store.value);",
		"}"
	]);
});

afterAll(() => {
	globalThis[REGISTRY].release(token);
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Load an instance with a reference holding a `Map`, run both probes as the module, and shut down.
 * @param {Array<object>} rules - Permission rules.
 * @returns {Promise<{self: object, handed: object, store: Map}>} What the module saw, and the host's map after.
 */
async function run(rules) {
	const store = new Map([
		["k", "v"],
		["obj", { n: 1 }]
	]);
	const api = await slothlet({
		base: path.join(ROOT, "api"),
		silent: true,
		diagnostics: true,
		reference: { store },
		permissions: { mode: "on", rules }
	});
	try {
		await api.slothlet.api.add("reader", path.join(ROOT, "reader"), { id: "reader" });
		const viaSelf = await api.reader.viaSelf();
		const viaHanded = await api.reader.viaHanded(api.slothlet.diag.reference);
		return { self: viaSelf, handed: viaHanded, store };
	} finally {
		await api.shutdown();
	}
}

const REFUSED = { error: "PERMISSION_DENIED" };
// A change under api.slothlet is refused as a namespace write, whichever route reached it.
const READ_ONLY = { error: "SLOTHLET_NAMESPACE_READ_ONLY" };

describe("builtins > namespace brand routes", () => {
	it("a module that may read the path reads through brand calls and changes nothing", async () => {
		const { self, handed, store } = await run([{ caller: "reader.**", target: "slothlet.diag.**", effect: "allow" }]);
		for (const [route, out] of [
			["self", self],
			["handed", handed]
		]) {
			expect(out.get, `${route}: get`).toEqual({ value: "v" });
			expect(out.size, `${route}: size`).toEqual({ value: 2 });
			expect(out.set, `${route}: set`).toEqual(READ_ONLY);
			expect(out.delete, `${route}: delete`).toEqual(READ_ONLY);
			expect(out.clear, `${route}: clear`).toEqual(READ_ONLY);
			expect(out.heldChange, `${route}: a change to what get handed out`).toEqual(READ_ONLY);
			expect(out.forEach, `${route}: forEach`).toEqual({ value: undefined });
			expect(out.forEachMap, `${route}: the map a callback is handed is what the module holds`).toBe(true);
			expect(out.forEachChange, `${route}: a change to what a callback was handed`).toEqual(READ_ONLY);
			expect(out.entriesChange, `${route}: a change to what an iterator yields`).toEqual(READ_ONLY);
		}
		expect([...store.keys()]).toEqual(["k", "obj"]);
		expect(store.get("obj").n).toBe(1);
	});

	it("a module denied the path but allowed one below it is refused every brand call on it", async () => {
		const { handed, store } = await run([
			{ caller: "reader.**", target: "slothlet.diag.**", effect: "allow" },
			{ caller: "reader.**", target: "slothlet.diag.reference.store", effect: "deny" },
			{ caller: "reader.**", target: "slothlet.diag.reference.store.below", effect: "allow" }
		]);
		// The path is denied, but a member below it is allowed: the store is handed out, and every use of it refused.
		expect(handed.reach).toBe(undefined);
		for (const name of ["get", "size", "set", "delete", "clear", "forEach", "entriesChange"])
			expect(handed[name], `handed: ${name}`).toEqual(REFUSED);
		expect([...store.keys()]).toEqual(["k", "obj"]);
		expect(store.get("obj").n).toBe(1);
	});
});
