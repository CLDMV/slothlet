/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-setter-by-reference.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter reached through a reference stored at another path is held to the rules on its own path, in a run nested in another.
 * @description
 * The host stores `holder.ref = data.obj`. Module code writing `self.holder.ref.v = 5`, where `v` is a setter of `data.obj`,
 * is a write at `data.obj.v`: a rule denying that write refuses it in a single run, and in a run inside another run.
 *
 * Fixture (written at run time): `data/data.mjs` exports `obj` with a setter `v`; `holder/holder.mjs` exports `slot`;
 * `user/user.mjs` writes through `self.holder.ref` and through `self.data.obj`.
 * @module tests/vitests/suites/run/run-nested-setter-by-reference
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-setter-by-reference");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	for (const folder of ["data", "user", "holder"]) mkdirSync(path.join(base, folder), { recursive: true });
	writeFileSync(
		path.join(base, "data", "data.mjs"),
		[
			"export const obj = {",
			"\t_v: 0,",
			"\tget v() {",
			"\t\treturn this._v;",
			"\t},",
			"\tset v(x) {",
			"\t\tthis._v = x;",
			"\t}",
			"};",
			"export function app() {",
			"\treturn obj._v;",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(base, "holder", "holder.mjs"), "export const slot = {};\n");
	writeFileSync(
		path.join(base, "user", "user.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export function viaRef(x) {",
			"\tself.holder.ref.v = x;",
			"\treturn self.holder.ref.v;",
			"}",
			"export function direct(x) {",
			"\tself.data.obj.v = x;",
			"\treturn self.data.obj.v;",
			"}",
			"export function viaCreate(x) {",
			"\tObject.create(self.holder.ref).v = x;",
			'\treturn "written";',
			"}",
			"export function viaReflect(x) {",
			'\tReflect.set(self.holder.ref, "v", x, {});',
			'\treturn "written";',
			"}",
			"export async function heldCreate(x, hold) {",
			"\tself.holder.ref.v;",
			"\thold.reached();",
			"\tawait hold.gate;",
			"\tObject.create(self.holder.ref).v = x;",
			'\treturn "written";',
			"}",
			"export async function heldReflect(x, hold) {",
			"\tself.holder.ref.v;",
			"\thold.reached();",
			"\tawait hold.gate;",
			'\tReflect.set(self.holder.ref, "v", x, {});',
			'\treturn "written";',
			"}"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = {
	"a deny on the setter's path": [{ caller: "user.**", target: "data.obj.v:write", effect: "deny" }],
	"an allow on the holder and a deny on data": [
		{ caller: "user.**", target: "holder.**:write", effect: "allow" },
		{ caller: "user.**", target: "data.**:write", effect: "deny" }
	]
};

const PLACES = {
	"a single run": ["plain"],
	"a run in a run": ["plain", "plain"],
	"a full run in a full run": ["full", "full"],
	"a partial run in a full run": ["full", "partial"],
	"a full scope in a full run": ["full", "scope"]
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * Run `fn` inside the nested places.
 * @param {object} api - The api.
 * @param {string[]} places - Each level's kind.
 * @param {function(): *} fn - The work.
 * @returns {Promise<*>} Its result.
 */
function inPlaces(api, places, fn) {
	const level = (kind) => (inner) =>
		kind === "scope"
			? api.slothlet.context.scope({ context: {}, isolation: "full", fn: inner })
			: api.slothlet.context.run(kind === "plain" ? {} : { isolation: kind }, inner);
	const go = (index) => (index === places.length ? fn() : level(places[index])(() => go(index + 1)));
	return go(0);
}

describe.each(CONFIGS)("a setter reached through a reference stored at another path ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.entries(RULES))("with %s", (_ruleLabel, rules) => {
		it.each(Object.entries(PLACES))("is refused in %s, as the write at its own path is", async (_placeLabel, places) => {
			const api = await slothlet({
				base: writeFixture(),
				silent: true,
				mode,
				runtime,
				permissions: { mode: "on", policy: "allow", rules }
			});
			try {
				await api.user;
				await api.data;
				await api.holder;
				api.holder.ref = api.data.obj;
				const direct = await inPlaces(api, places, async () => {
					try {
						return await api.user.direct(5);
					} catch (error) {
						return error.code;
					}
				});
				const viaRef = await inPlaces(api, places, async () => {
					try {
						return await api.user.viaRef(5);
					} catch (error) {
						return error.code;
					}
				});
				expect(direct).toBe("PERMISSION_DENIED");
				expect(viaRef).toBe("PERMISSION_DENIED");
				expect(api.data.app()).toBe(0);
			} finally {
				await api.shutdown();
			}
		});

		it.each(Object.entries(PLACES))(
			"is refused in %s when written on an object inheriting from the reference, or given a receiver",
			async (_placeLabel, places) => {
				const api = await slothlet({
					base: writeFixture(),
					silent: true,
					mode,
					runtime,
					permissions: { mode: "on", policy: "allow", rules }
				});
				try {
					await api.user;
					await api.data;
					await api.holder;
					api.holder.ref = api.data.obj;
					const attempt = (name) =>
						inPlaces(api, places, async () => {
							try {
								return await api.user[name](5);
							} catch (error) {
								return error.code;
							}
						});
					expect(await attempt("direct")).toBe("PERMISSION_DENIED");
					expect(await attempt("viaCreate")).toBe("PERMISSION_DENIED");
					expect(await attempt("viaReflect")).toBe("PERMISSION_DENIED");
					expect(api.data.app()).toBe(0);
				} finally {
					await api.shutdown();
				}
			}
		);

		it.each([
			["a single run", ["plain"]],
			["a full run", ["full"]]
		])(
			"is refused in %s on an object inheriting from the reference, or given a receiver, once the host has removed the setter the run started with",
			async (_placeLabel, places) => {
				const api = await slothlet({
					base: writeFixture(),
					silent: true,
					mode,
					runtime,
					permissions: { mode: "on", policy: "allow", rules }
				});
				try {
					await api.user;
					await api.data;
					await api.holder;
					api.holder.ref = api.data.obj;
					for (const name of ["heldCreate", "heldReflect"]) {
						let release;
						const gate = new Promise((resolve) => {
							release = resolve;
						});
						let reached;
						const at = new Promise((resolve) => {
							reached = resolve;
						});
						const code = await inPlaces(api, places, async () => {
							const pending = api.user[name](5, { reached, gate }).then(
								(value) => value,
								(error) => error.code
							);
							await at;
							Reflect.deleteProperty(api.data.obj, "v");
							release();
							return pending;
						});
						expect(code).toBe("PERMISSION_DENIED");
						expect(api.data.app()).toBe(0);
						// The next attempt starts from the setter back in place.
						Reflect.defineProperty(api.data.obj, "v", {
							configurable: true,
							get() {
								return this._v;
							},
							set(x) {
								this._v = x;
							}
						});
					}
				} finally {
					await api.shutdown();
				}
			}
		);
	});
});
