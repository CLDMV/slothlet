/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-define-new-name.test.vitest.mjs
 *	@Date: 2026-12-22T14:37:34-08:00 (1797979054)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:56:16-08:00 (1798070176)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition of a new name a full run makes on `self` stays in the run, with a tree of its own or
 * without one.
 * @description
 * A full-isolation run acts on a copy of the tree it is given, never on the instance: a member a module of the run
 * defines on `self` — a value-only one with the attributes left at their defaults, so non-configurable (#2041), an
 * accessor with `get` and `set`, one with `configurable: true`, or a new name on a node below the root — is kept by
 * the run and its tree, and the instance has no such member once the run is over (a later run does not see it
 * either). A second definition of the same
 * name in the run behaves as it does on a plain object holding a non-configurable member: the same descriptor is
 * accepted, a different one is refused with a `TypeError`.
 *
 * The run gets a tree of its own the way the issue's repro does: the run mounts a module. Without a mount the run
 * has no tree, and the definition stays in the run's record the same way. Eager and lazy; async and live; with the
 * permission system on (the default policy, no rules), off and disabled.
 *
 * Fixture: written at `tmp/run-define-new-name` by the suite, so module code and the host's code run the same
 * statements; the module the run mounts to get its tree is written beside it.
 * @module tests/vitests/suites/run/run-define-new-name
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-define-new-name");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");

/**
 * Define on `self` (or on a node below it) and read back, as module code makes the change.
 * Written into the module fixture by its source, so module code and the host's code run the same statements.
 * @param {object} s - `self`.
 * @param {string} where - Where to define: `"root"` or `"nest"`.
 * @param {string} tag - The member's name suffix, so each call defines its own.
 * @param {string} kind - `"value"`, `"accessor"`, `"configurable"`, `"same"` or `"different"`.
 * @returns {object} What each step answered, or the error's code.
 */
function defineSteps(s, where, tag, kind) {
	const at = () => (where === "nest" ? s.nest : s);
	const name = `h${tag}`;
	const attempt = (change) => {
		try {
			const made = change();
			return { outcome: "ok", returnedSelf: made === at(), read: at()[name] };
		} catch (error) {
			return { outcome: error?.code ?? error?.constructor?.name ?? String(error), read: at()[name] };
		}
	};
	if (kind === "value") return attempt(() => Object.defineProperty(at(), name, { value: 2 }));
	if (kind === "accessor") return attempt(() => Object.defineProperty(at(), name, { get: () => 2, set: () => {} }));
	if (kind === "configurable") return attempt(() => Object.defineProperty(at(), name, { value: 2, configurable: true }));
	// A first definition, then a second one of the same name: the same descriptor again, or a different one.
	const first = attempt(() => Object.defineProperty(at(), name, { value: 2 }));
	const second =
		kind === "same"
			? attempt(() => Object.defineProperty(at(), name, { value: 2 }))
			: attempt(() => Object.defineProperty(at(), name, { value: 3 }));
	return { first, second };
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(
		path.join(BASE, "writer.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			`const defineSteps = ${defineSteps.toString()};`,
			"export function define(where, tag, kind) {",
			"\treturn defineSteps(self, where, tag, kind);",
			"}",
			"export function assign(name, value) {",
			"\tself[name] = value;",
			"}",
			"export function other(kind, tag) {",
			"\tconst name = kind === 'symbol' ? Symbol.for(`h${tag}`) : `h${tag}`;",
			"\tif (kind === 'reflect') return { made: Reflect.defineProperty(self, name, { value: 2 }), read: self[name] };",
			"\tif (kind === 'many') { Object.defineProperties(self, { [name]: { value: 2 }, [`${name}x`]: { value: 3 } }); return { read: self[name], readX: self[`${name}x`] }; }",
			"\tObject.defineProperty(self, name, { value: 2 });",
			"\treturn { read: self[name] };",
			"}",
			"export function refusals(tag) {",
			"\tconst name = `h${tag}`;",
			"\tObject.defineProperty(self, name, { value: 2 });",
			"\treturn { del: Reflect.deleteProperty(self, name), redefined: Reflect.defineProperty(self, name, { value: 3 }), read: self[name] };",
			"}",
			"export async function viaView(tag) {",
			"\tconst name = `h${tag}`;",
			"\treturn self.slothlet.context.run.self({}, async (view) => {",
			`\t\tawait self.slothlet.api.add('extraV' + tag, ${JSON.stringify(EXTRA)}, { id: 'extraV' + tag });`,
			"\t\tObject.defineProperty(view, name, { value: 2 });",
			"\t\treturn { read: view[name], del: Reflect.deleteProperty(view, name), redefined: Reflect.defineProperty(view, name, { value: 3 }) };",
			"\t});",
			"}",
			"export function read(where, tag) {",
			"\ttry {",
			'\t\tconst node = where === "nest" ? self.nest : self;',
			'\t\treturn { outcome: "ok", seen: node[`h${tag}`] };',
			"\t} catch (error) {",
			"\t\treturn { outcome: error?.code ?? error?.constructor?.name ?? String(error) };",
			"\t}",
			"}"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(BASE, "nest.mjs"), "export default { in: 1 };\n");
	writeFileSync(path.join(EXTRA, "extra.mjs"), "export function ping() {\n\treturn 1;\n}\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const permissions of ["omitted", "off", "disabled"]) CONFIGS.push({ runtime, mode, permissions });
	}
}

/**
 * Boot the fixture.
 * @param {{runtime: string, mode: string, permissions: string}} config - The configuration.
 * @returns {Promise<object>} The api.
 */
async function make({ runtime, mode, permissions }, extra = {}) {
	return slothlet({
		...extra,
		base: BASE,
		mode,
		runtime,
		silent: true,
		api: { mutations: { freeze: true } },
		...(permissions === "off" || permissions === "disabled" ? { permissions } : {})
	});
}

/**
 * Run `fn` in a full-isolation run, after the run has mounted a module when `ownTree` is set, so the run has a tree
 * of its own.
 * @param {object} api - The api.
 * @param {boolean} ownTree - Whether the run mounts a module first.
 * @param {function(): *} fn - What runs, through the fixture's module.
 * @returns {Promise<*>} What `fn` answered.
 */
async function inRun(api, ownTree, fn) {
	return api.slothlet.context.run({}, async () => {
		if (ownTree) await api.slothlet.api.add("extra2041", EXTRA, { id: "extra2041" });
		return fn();
	});
}

describe.each(CONFIGS)(
	"a definition of a new name a full run makes on self stays in the run ($runtime, $mode, permissions $permissions)",
	(config) => {
		/**
		 * The plain twin of the second-definition steps, on an object holding a non-configurable member.
		 * @param {string} kind - `"same"` or `"different"`.
		 * @returns {object} What each definition answered.
		 */
		function plainTwice(kind) {
			const plain = {};
			Object.defineProperty(plain, "hT", { value: 2 });
			let second;
			try {
				Object.defineProperty(plain, "hT", kind === "same" ? { value: 2 } : { value: 3 });
				second = { outcome: "ok", returnedSelf: true, read: plain.hT };
			} catch (error) {
				second = { outcome: error.constructor.name, read: plain.hT };
			}
			return { first: { outcome: "ok", returnedSelf: true, read: 2 }, second };
		}

		it("a value-only define with the attributes at their defaults stays in the run, and the instance has no member after it", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.define("root", "A", "value"));
			expect(answered).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			// A later run does not see it: the member stayed in the run that defined it, whose tree is gone.
			expect(await inRun(api, true, () => api.writer.read("root", "A"))).toEqual({ outcome: "ok", seen: undefined });
			// The instance has no such member once the run is over.
			expect(Object.getOwnPropertyDescriptor(api, "hA")).toBeUndefined();
			expect(api.hA).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a define in a run with no tree of its own stays in the run the same way", async () => {
			const api = await make(config);
			const answered = await inRun(api, false, () => api.writer.define("root", "B", "value"));
			expect(answered).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			expect(Object.getOwnPropertyDescriptor(api, "hB")).toBeUndefined();
			expect(api.hB).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("an accessor define with get and set stays in the run", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.define("root", "C", "accessor"));
			expect(answered).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			expect(Object.getOwnPropertyDescriptor(api, "hC")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a define with configurable true stays in the run", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.define("root", "D", "configurable"));
			expect(answered).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			expect(Object.getOwnPropertyDescriptor(api, "hD")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a new name defined on a node below the root stays in the run", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.define("nest", "E", "value"));
			expect(answered).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			// The instance's node has no such member, and holds what it held.
			expect(Object.getOwnPropertyDescriptor(api.nest, "hE")).toBeUndefined();
			expect(api.nest.in).toBe(1);
			await api.slothlet.shutdown();
		});

		it("a second define of the same name in the run behaves as on a plain object holding a non-configurable member", async () => {
			const api = await make(config);
			for (const kind of ["same", "different"]) {
				const answered = await inRun(api, true, () => api.writer.define("root", `F${kind}`, kind));
				expect(answered, kind).toEqual(plainTwice(kind));
			}
			// The instance has no member of either name after the runs.
			expect(Object.getOwnPropertyDescriptor(api, "hFsame")).toBeUndefined();
			expect(Object.getOwnPropertyDescriptor(api, "hFdifferent")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a define a host setter makes on another instance during the run's write is that instance's, as on a plain object", async () => {
			const api = await make(config);
			const api2 = await make(config);
			Object.defineProperty(api, "acc", {
				configurable: true,
				get: () => 1,
				set() {
					Object.defineProperty(api2, "made2", { value: 1 });
				}
			});
			await inRun(api, true, () => api.writer.assign("acc", 5));
			expect(Object.getOwnPropertyDescriptor(api2, "made2")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
			expect(Reflect.deleteProperty(api2, "made2")).toBe(false);
			expect(Reflect.defineProperty(api2, "made2", { value: 2 })).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, "made2")).toBeUndefined();
			await api.slothlet.shutdown();
			await api2.slothlet.shutdown();
		});

		it.each(["reflect", "many", "symbol"])("a %s define of a new name stays in the run", async (kind) => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.other(kind, "G"));
			expect(answered.read).toBe(2);
			for (const key of ["hG", "hGx", Symbol.for("hG")]) expect(Object.getOwnPropertyDescriptor(api, key)).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a define through the host's run view stays in the run, and the view refuses a delete and a redefinition as a plain object does", async () => {
			const api = await make(config);
			const answered = await api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extraH", EXTRA, { id: "extraH" });
				Object.defineProperty(view, "hH", { value: 2 });
				return { read: view.hH, del: Reflect.deleteProperty(view, "hH"), redefined: Reflect.defineProperty(view, "hH", { value: 3 }) };
			});
			expect(answered).toEqual({ read: 2, del: false, redefined: false });
			expect(Object.getOwnPropertyDescriptor(api, "hH")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a define through a run view a module opens stays in the run, and the view refuses a delete and a redefinition", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.viaView("M"));
			expect(answered).toEqual({ read: 2, del: false, redefined: false });
			expect(Object.getOwnPropertyDescriptor(api, "hM")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("a delete and a redefinition through self in the run are refused as on a plain object holding a non-configurable member", async () => {
			const api = await make(config);
			const answered = await inRun(api, true, () => api.writer.refusals("R"));
			expect(answered).toEqual({ del: false, redefined: false, read: 2 });
			expect(Object.getOwnPropertyDescriptor(api, "hR")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		it("runs that each have a tree keep a define to the run that made it: neither the outer run nor the instance holds an inner run's", async () => {
			const api = await make(config);
			const answered = await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extraO", EXTRA, { id: "extraO" });
				const inner = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("extraI", EXTRA, { id: "extraI" });
					return api.writer.define("root", "N", "value");
				});
				return { inner, outerSees: api.writer.read("root", "N") };
			});
			expect(answered.inner).toEqual({ outcome: "ok", returnedSelf: true, read: 2 });
			expect(answered.outerSees).toEqual({ outcome: "ok", seen: undefined });
			expect(Object.getOwnPropertyDescriptor(api, "hN")).toBeUndefined();
			await api.slothlet.shutdown();
		});

		// Plain JS accepts the redefinition of a configurable member as non-configurable. A root member a run fixes
		// cannot be held without the target the run shares with the instance (#1383's class), so it throws a TypeError
		// instead (#2123). Once #1464 lands (fixed api members refused by default) this answers #1464's named refusal,
		// not a bare TypeError; whichever lands second updates this row to match.
		it.fails(
			"a configurable member redefined as non-configurable through the host's run view in a run with a tree is accepted, as on a plain object",
			async () => {
				const api = await make(config);
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extraX", EXTRA, { id: "extraX" });
					Object.defineProperty(view, "ax", { get: () => 1, configurable: true });
					Object.defineProperty(view, "ax", { configurable: false });
				});
				expect(Object.getOwnPropertyDescriptor(api, "ax")).toBeUndefined();
				await api.slothlet.shutdown();
			}
		);
	}
);

describe.each(CONFIGS.filter((config) => config.permissions === "omitted"))(
	"a write deny on the root still refuses a define in a run with a tree ($runtime, $mode)",
	(config) => {
		it("refuses with PERMISSION_DENIED and leaves the instance without the member", async () => {
			const api = await make(config, {
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "writer.**", target: "hDeny", effect: "deny" }] }
			});
			const answered = await inRun(api, true, () => api.writer.define("root", "Deny", "value"));
			expect(answered.outcome).toBe("PERMISSION_DENIED");
			expect(Object.getOwnPropertyDescriptor(api, "hDeny")).toBeUndefined();
			await api.slothlet.shutdown();
		});
	}
);
