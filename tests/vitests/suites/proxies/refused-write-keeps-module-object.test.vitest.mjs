/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/refused-write-keeps-module-object.test.vitest.mjs
 *	@Date: 2026-12-12T09:57:57-08:00 (1797098277)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:57:57-08:00 (1797098277)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write the node refuses leaves the module's own object as it was.
 *
 * @description
 * A module exports a plain object with another inside it. The host defines a member of the object read-only through the
 * node, then writes it: once by the host through `api` and once by module code through `self`, by assignment and by
 * `Reflect.set`. On a plain object the write is refused and the object keeps what it held; the module reads its own
 * object back through a function it exports and must see the same. A write to a member that is not read-only is the
 * control: it is made, and the module's object holds it.
 *
 * The expected values come from the same steps on a plain object. Eager and lazy, async and live, permissions off and
 * on, with the node loaded before the writes and with it not loaded yet.
 *
 * Fixture: `api_tests/api_test_refused_write_module_object`.
 *
 * @module tests/vitests/suites/proxies/refused-write-keeps-module-object
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_refused_write_module_object/api");
const MOUNTED = path.resolve("api_tests/api_test_refused_write_module_object/mounted");

const RULES = [
	{ caller: "writer.**", target: "cfg.**:write", effect: "allow" },
	{ caller: "writer.**", target: "cfg:write", effect: "allow" }
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow", rules: RULES } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/** The member each level reads back, as the module's own function reports it. */
const KEY = { own: "p", nested: "q" };

/**
 * The same steps on a plain object.
 * @param {"own"|"nested"} level - Which object.
 * @param {"assign"|"reflect"} how - How the write is made.
 * @param {string} key - The member written.
 * @param {boolean} readOnly - Whether the member is defined read-only first.
 * @returns {{wrote: string|boolean, read: number, peek: object}} What the write answered and what the objects hold.
 */
function twinOf(level, how, key, readOnly) {
	const plain = { p: 1, free: 1, inner: { q: 1 } };
	const object = level === "nested" ? plain.inner : plain;
	if (readOnly) Object.defineProperty(object, key, { value: 1, writable: false, enumerable: true, configurable: true });
	let wrote;
	if (how === "reflect") wrote = Reflect.set(object, key, 9);
	else {
		try {
			object[key] = 9;
			wrote = "done";
		} catch (error) {
			wrote = error.name;
		}
	}
	return {
		wrote,
		read: object[key],
		peek: { p: plain.p, free: plain.free, q: plain.inner.q, keys: Object.keys(plain), innerKeys: Object.keys(plain.inner) }
	};
}

describe.each(CONFIGS)("a refused write leaves the module's own object alone ($mode, $runtime, $label)", ({ mode, runtime, options }) => {
	/** @type {object|null} The instance under test. */
	let api = null;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture, with `cfg` loaded or not.
	 * @param {boolean} loaded - Whether to load `cfg` first.
	 * @returns {Promise<object>} The api.
	 */
	async function load(loaded) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
		if (loaded) await api.cfg;
		return api;
	}

	/**
	 * Make the steps through the node.
	 * @param {boolean} loaded - Whether `cfg` is loaded first.
	 * @param {"own"|"nested"} level - Which object.
	 * @param {"host"|"module"} by - Who writes.
	 * @param {"assign"|"reflect"} how - How the write is made.
	 * @param {string} key - The member written.
	 * @param {boolean} readOnly - Whether the member is defined read-only first.
	 * @returns {Promise<{wrote: string|boolean, read: number, peek: object}>} The same answers as {@link twinOf}.
	 */
	async function steps(loaded, level, by, how, key, readOnly) {
		await load(loaded);
		const node = level === "nested" ? api.cfg.plain.inner : api.cfg.plain;
		if (readOnly) Object.defineProperty(node, key, { value: 1, writable: false, enumerable: true, configurable: true });
		let wrote;
		if (by === "module") wrote = await (how === "reflect" ? api.writer.reflectSet(level, key, 9) : api.writer.assign(level, key, 9));
		else if (how === "reflect") wrote = Reflect.set(node, key, 9);
		else {
			try {
				node[key] = 9;
				wrote = "done";
			} catch (error) {
				wrote = error.name;
			}
		}
		const read = (level === "nested" ? (await api.cfg).plain.inner : (await api.cfg).plain)[key];
		const peek = await api.cfg.peek();
		return { wrote, read, peek };
	}

	/**
	 * The steps on the node, with a reload of the mounted module between the definition and the write.
	 * @param {"own"|"nested"} level - Which object.
	 * @param {"assign"|"reflect"} how - How the write is made.
	 * @returns {Promise<{wrote: string|boolean, read: number, peek: object}>} The same answers as {@link twinOf}.
	 */
	async function stepsAfterReload(level, how) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
		await api.slothlet.api.add("holder", MOUNTED, { id: "holder" });
		const key = KEY[level];
		const before = await api.holder.cfg;
		const object = level === "nested" ? before.plain.inner : before.plain;
		Object.defineProperty(object, key, { value: 1, writable: false, enumerable: true, configurable: true });
		await api.slothlet.api.reload("holder");
		const after = await api.holder.cfg;
		const node = level === "nested" ? after.plain.inner : after.plain;
		let wrote;
		if (how === "reflect") wrote = Reflect.set(node, key, 9);
		else {
			try {
				node[key] = 9;
				wrote = "done";
			} catch (error) {
				wrote = error.name;
			}
		}
		return { wrote, read: node[key], peek: await api.holder.cfg.peek() };
	}

	describe.each(["own", "nested"])("%s member, defined read-only and reloaded", (level) => {
		describe.each(["assign", "reflect"])("by %s", (how) => {
			it("a write the reloaded member refuses leaves the module's object with the value the member holds", async () => {
				const seen = await stepsAfterReload(level, how);
				const twin = twinOf(level, how, KEY[level], true);
				expect(seen.wrote).toEqual(twin.wrote);
				expect(seen.read).toBe(twin.read);
				expect(seen.peek).toEqual(twin.peek);
			});
		});
	});

	// Without a reload: a few rows that guard the same write by the host and by module code, and the control.
	it("a write to a member defined read-only is refused and the module's object keeps its value (host, assignment, own, not loaded)", async () => {
		const seen = await steps(false, "own", "host", "assign", "p", true);
		const twin = twinOf("own", "assign", "p", true);
		expect(seen).toEqual({ wrote: twin.wrote, read: twin.read, peek: twin.peek });
	});

	it("a write to a nested member defined read-only is refused and the module's object keeps its value (module, Reflect.set, loaded)", async () => {
		const seen = await steps(true, "nested", "module", "reflect", "q", true);
		const twin = twinOf("nested", "reflect", "q", true);
		expect(seen).toEqual({ wrote: twin.wrote, read: twin.read, peek: twin.peek });
	});

	it("control: a write to a member not defined read-only is made and the module's object holds it", async () => {
		const seen = await steps(true, "own", "host", "assign", "free", false);
		const twin = twinOf("own", "assign", "free", false);
		expect(seen).toEqual({ wrote: twin.wrote, read: twin.read, peek: twin.peek });
	});
});
