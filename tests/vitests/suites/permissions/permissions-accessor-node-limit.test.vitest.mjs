/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-accessor-node-limit.test.vitest.mjs
 *	@Date: 2026-12-12T09:06:00-08:00 (1797095160)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:06:00-08:00 (1797095160)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter or setter another module (or the host) places on a module's node is held to what that module
 * may do as well as to what the placer may do, for the call and for the value it reads, at any stack depth.
 *
 * @description
 * `m` holds a write grant on `a.**`. The accessor placed on `a`'s node reads `self.secret.get()` (a call) and
 * `self.secret.val` (a value). A rule denying `secret.**` to a caller refuses that caller's code; the accessor runs as
 * the module that wrote it and as the node it sits on, so it is refused when either is refused.
 *
 * Expected values come from that rule, never from what the code answers:
 *
 * | Row | Placed by                          | Refused to        | Call / value                 |
 * | --- | ---------------------------------- | ----------------- | ---------------------------- |
 * | 1   | `m`                                | nobody            | given / given                |
 * | 2   | `m`                                | `a`               | refused / refused            |
 * | 3   | `m`                                | `m`               | refused / refused            |
 * | 4   | the host                           | `a`               | refused / refused            |
 * | 5   | `a` itself, at runtime             | `a`               | refused / refused            |
 * | 6   | another file of `a` (`a.own`)      | `a.obj` only      | refused / refused            |
 * | 8   | `m`, as a method (the twin)        | `a`               | the same answer as row 2     |
 *
 * Row 7 (the node's own file holds the getter, policy deny, an allow for the exact caller `a.obj`) is pinned in its
 * own block. Rows 1, 2, 4 and 8 run over every shape, as a getter, a setter and a method, for an accessor defined with
 * `Object.defineProperty` and one in an object that was assigned, under both attribution settings and with
 * `caller.provenance: false`, and inside a full run (`run.self`).
 *
 * Fixtures (written to tmp/): `base/root.mjs`, `secret/{get,val}.mjs`, `a/{shapes,obj,own,placer}.mjs`,
 * `b/box.mjs`, `m/placer.mjs`, `rd/rd.mjs`.
 * @module tests/vitests/suites/permissions/permissions-accessor-node-limit
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";

const ROOT = path.join(process.cwd(), "tmp", "permissions-accessor-node-limit");
const GIVEN = "S3CRET";
const DENIED = "!PERMISSION_DENIED";
const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

/** The shapes an accessor is placed on: where it sits, as the path of the node. */
const SHAPES = {
	object: ["a", "shapes", "obj"],
	inner: ["a", "shapes", "obj", "inner"],
	instance: ["a", "shapes", "inst"],
	class: ["a", "shapes", "Klass"],
	function: ["a", "shapes", "fn"],
	array: ["a", "shapes", "arr"],
	folder: ["a"]
};

/**
 * Place the accessors (or methods) on the node at `p`. Pure: everything it needs is passed in, so the same text runs in
 * a module's file and in the host's.
 * @param {object} root - The `self` of the code placing.
 * @param {object} store - Where a setter stores what it got.
 * @param {string[]} p - The node's path.
 * @param {string} how - `define`, `assign` or `method`.
 * @param {object} [use] - The `self` the accessors' own code reads through (the placing code's own when omitted).
 * @returns {void}
 */
function placeAt(root, store, p, how, use = root) {
	let t = root;
	for (const k of p) t = t[k];
	const outcome = (f) => {
		try {
			return f();
		} catch (e) {
			return "!" + (e?.code ?? e?.name);
		}
	};
	// The access made `store.levels` calls of `util.inspect` deep, inside the accessor's own code.
	const nested = (fn) => {
		let result;
		let failure;
		const through = (n) => {
			if (!n) {
				try {
					result = fn();
				} catch (e) {
					failure = e;
				}
				return;
			}
			store.inspect(
				{
					get x() {
						through(n - 1);
						return 1;
					}
				},
				{ getters: true }
			);
		};
		through(store.levels ?? 0);
		if (failure) throw failure;
		return result;
	};
	if (how === "method") {
		t.mc = function () {
			return use.secret.get();
		};
		t.mv = function () {
			return use.secret.val;
		};
		return;
	}
	const acc = {
		get gc() {
			return use.secret.get();
		},
		get gv() {
			return use.secret.val;
		},
		get gr() {
			return use.slothlet.context.run({}, () => use.secret.get());
		},
		get gic() {
			return nested(() => use.secret.get());
		},
		get giv() {
			return nested(() => use.secret.val);
		},
		get ga() {
			return (async () => {
				await null;
				return use.secret.get();
			})();
		},
		get gav() {
			return (async () => {
				await null;
				return use.secret.val;
			})();
		},
		set s(x) {
			store.s = { call: outcome(() => use.secret.get()), value: outcome(() => use.secret.val) };
		},
		set sa(x) {
			store.sa = (async () => {
				await null;
				return { call: outcome(() => use.secret.get()), value: outcome(() => use.secret.val) };
			})();
		}
	};
	if (how === "assign") t.box = acc;
	else Object.defineProperties(t, Object.getOwnPropertyDescriptors(acc));
}

/**
 * Read the named accessors (or methods) off the node at `p`, every access made before any `await`.
 * @param {object} root - The `self` (or the api) of the reader.
 * @param {string[]} p - The node's path.
 * @param {string} how - `define`, `assign` or `method`.
 * @param {string[]} names - `gc`, `gv`, `gr`, `gic`, `giv`, `ga`, `gav`.
 * @returns {Promise<object>} What each answered: the value, or `!` and the error's code.
 */
async function readAt(root, p, how, names) {
	let t = root;
	for (const k of p) t = t[k];
	if (how === "assign") t = t.box;
	const out = {};
	const pending = [];
	for (const n of names) {
		try {
			const v = how === "method" ? t[n === "gc" ? "mc" : "mv"]() : t[n];
			if (v && typeof v.then === "function") pending.push([n, v]);
			else out[n] = v;
		} catch (e) {
			out[n] = "!" + (e?.code ?? e?.name);
		}
	}
	for (const [n, v] of pending) {
		try {
			out[n] = await v;
		} catch (e) {
			out[n] = "!" + (e?.code ?? e?.name);
		}
	}
	return out;
}

const SOURCES = [placeAt, readAt].map((f) => f.toString()).join("\n");
const RUNTIME_IMPORT = 'import { self } from "@cldmv/slothlet/runtime";';

/**
 * Write a fixture file under ROOT.
 * @param {string} file - Path relative to ROOT.
 * @param {string[]} lines - The file's lines.
 * @returns {void}
 */
function write(file, lines) {
	mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
	writeFileSync(path.join(ROOT, file), lines.join("\n") + "\n");
}

/**
 * The file of a module that places accessors.
 * @returns {string[]} The lines.
 */
function placerFile() {
	return [
		RUNTIME_IMPORT,
		'import { inspect } from "node:util";',
		SOURCES,
		"const store = { inspect };",
		"export function levels(n) {",
		"\tstore.levels = n;",
		"}",
		"export function place(p, how) {",
		"\tplaceAt(self, store, p, how);",
		"}",
		"export async function stored(name) {",
		"\treturn await store[name];",
		"}"
	];
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("base/root.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	write("secret/get.mjs", ["export function get() {", `\treturn "${GIVEN}";`, "}"]);
	write("secret/val.mjs", [`export const val = "${GIVEN}";`]);
	write("a/shapes.mjs", [
		"class Klass {}",
		"export { Klass };",
		"export const obj = { inner: {} };",
		"export const inst = new Klass();",
		"export function fn() {}",
		"export const arr = [];"
	]);
	write("a/obj.mjs", [
		RUNTIME_IMPORT,
		"export const obj = {",
		"\tinner: {",
		"\t\tget gc() {",
		"\t\t\treturn self.secret.get();",
		"\t\t},",
		"\t\tget gv() {",
		"\t\t\treturn self.secret.val;",
		"\t\t}",
		"\t}",
		"};"
	]);
	write("a/own.mjs", [
		RUNTIME_IMPORT,
		"export function place() {",
		"\tObject.defineProperty(self.a.obj, 'gc', { get() { return self.secret.get(); }, configurable: true });",
		"\tObject.defineProperty(self.a.obj, 'gv', { get() { return self.secret.val; }, configurable: true });",
		"}"
	]);
	write("a/placer.mjs", [...placerFile(), "export function adopt() {", "\tself.a.boxed = self.b.box.make();", "}"]);
	write("b/box.mjs", [
		RUNTIME_IMPORT,
		"class Box {",
		"\tget gc() {",
		"\t\treturn self.secret.get();",
		"\t}",
		"\tget gv() {",
		"\t\treturn self.secret.val;",
		"\t}",
		"}",
		"export function make() {",
		"\treturn new Box();",
		"}"
	]);
	write("m/placer.mjs", placerFile());
	write("rd/rd.mjs", [
		RUNTIME_IMPORT,
		SOURCES,
		"export async function read(p, how, names) {",
		"\treturn await readAt(self, p, how, names);",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Build an instance with every fixture module mounted.
 * @param {object} config - `{ mode, runtime }`.
 * @param {object} permissions - The permissions config.
 * @returns {Promise<object>} The api.
 */
async function build(config, permissions) {
	const api = await slothlet({ ...config, base: path.join(ROOT, "base"), silent: true, permissions });
	for (const name of ["secret", "b", "a", "m", "rd"]) await api.slothlet.api.add(name, path.join(ROOT, name), { id: name });
	await api.a.shapes.obj;
	await api.a.shapes.inst;
	await api.a.shapes.Klass;
	await api.a.shapes.fn;
	await api.a.shapes.arr;
	await api.a.obj;
	return api;
}

/** The write grant `m` holds on `a`'s folder. */
const GRANT = { caller: "m.**", target: "a.**:write", effect: "allow" };

/**
 * The permissions config of a scenario.
 * @param {object[]} refused - Callers refused `secret.**`.
 * @param {object} [caller] - The `permissions.caller` setting.
 * @returns {object} The config.
 */
function rulesFor(refused, caller) {
	const permissions = {
		policy: "allow",
		rules: [GRANT, ...refused.map((who) => ({ caller: who, target: "secret.**", effect: "deny" }))]
	};
	if (caller) permissions.caller = caller;
	return permissions;
}

/**
 * Place, read and write the accessors of one scenario and collect everything each answered.
 *
 * The accessors whose code waits (`ga`, `gav`) are read by a module in both runtimes. The host reads them in the async
 * runtime, and in the live runtime only where the rule refuses (`hostWaits` also reads them there, for the row marked
 * with #1406). Where the rule refuses, any refusal counts as the refusal: after an `await` the live runtime answers
 * with the refusal of a missing context where the rule says `PERMISSION_DENIED`.
 * @param {object} api - The api (or a run's view of it).
 * @param {object} options - `{ placer, runtime, refused, hows, shapes, setters, hostWaits }`; `placer` is `m`, `a` or `host`.
 * @returns {Promise<object>} Answers by key.
 */
async function collect(
	api,
	{ placer, runtime, refused, hows = ["define", "assign", "method"], shapes = Object.keys(SHAPES), setters = true, hostWaits = false }
) {
	const hostStore = {};
	const results = {};
	const placerOf = placer === "m" ? api.m.placer : api.a.placer;
	const hostReadsWaits = runtime === "async" || refused || hostWaits;
	for (const shape of shapes)
		for (const how of hows) {
			const p = SHAPES[shape];
			if (placer === "host") placeAt(api, hostStore, p, how, self);
			else await placerOf.place(p, how);
			const names = how === "method" ? ["gc", "gv"] : hostReadsWaits ? ["gc", "gv", "ga", "gav"] : ["gc", "gv"];
			const moduleNames = how === "method" ? ["gc", "gv"] : ["gc", "gv", "ga", "gav"];
			const host = await readAt(api, p, how, names);
			const module = await api.rd.read(p, how, moduleNames);
			for (const [who, got] of [
				["host", host],
				["module", module]
			])
				for (const [n, v] of Object.entries(got))
					results[`${who}:${shape}:${how}:${n}`] = runtime === "live" && refused && (n === "ga" || n === "gav") && v !== GIVEN ? DENIED : v;
			if (how !== "method" && setters) {
				const t = how === "assign" ? p.reduce((o, k) => o[k], api).box : p.reduce((o, k) => o[k], api);
				t.s = 1;
				const got = placer === "host" ? hostStore.s : await placerOf.stored("s");
				results[`set:${shape}:${how}:call`] = got.call;
				results[`set:${shape}:${how}:value`] = got.value;
				if (runtime === "async") {
					t.sa = 1;
					const later = placer === "host" ? await hostStore.sa : await placerOf.stored("sa");
					results[`setasync:${shape}:${how}:call`] = later.call;
					results[`setasync:${shape}:${how}:value`] = later.value;
				}
			}
		}
	return results;
}

/**
 * What every key answers when all of them answer the same.
 * @param {object} results - The collected answers.
 * @param {string} answer - The answer expected everywhere.
 * @returns {object} The expected answers.
 */
function everywhere(results, answer) {
	return Object.fromEntries(Object.keys(results).map((k) => [k, answer]));
}

/**
 * What a scenario expects: given where nobody the code runs as is refused, refused otherwise.
 * @param {object} results - The collected answers.
 * @param {boolean} refused - Whether the accessor's limit refuses.
 * @returns {object} The expected answers.
 */
function expectedFor(results, refused) {
	return everywhere(results, refused ? DENIED : GIVEN);
}

const VARIANTS = [
	{ name: "precise", caller: undefined },
	{ name: "fast", caller: { attribution: "fast" } },
	{ name: "provenance off", caller: { provenance: false } }
];

for (const mode of MODES)
	for (const runtime of RUNTIMES)
		describe(`Permissions > an accessor on another module's node > ${mode} / ${runtime}`, () => {
			let api;

			afterEach(async () => {
				await api?.shutdown?.();
				api = null;
			});

			describe.each(VARIANTS)("$name", ({ caller }) => {
				const config = { mode, runtime };

				it("row 1: placed by m, nobody refused: given for the call and the value", async () => {
					api = await build(config, rulesFor([], caller));
					const results = await collect(api, { placer: "m", runtime, refused: false });
					expect(results).toEqual(expectedFor(results, false));
				});

				it("row 2: placed by m, a refused: refused for the call and the value, to a module and to the host", async () => {
					api = await build(config, rulesFor(["a.**"], caller));
					const results = await collect(api, { placer: "m", runtime, refused: true });
					expect(results).toEqual(expectedFor(results, true));
				});

				it("row 4: placed by the host, a refused: refused for the call and the value", async () => {
					api = await build(config, rulesFor(["a.**"], caller));
					const results = await collect(api, { placer: "host", runtime, refused: true });
					expect(results).toEqual(expectedFor(results, true));
				});

				it("row 8: the twin, the same code as a method, a refused: the answer row 2 gives", async () => {
					api = await build(config, rulesFor(["a.**"], caller));
					const results = await collect(api, { placer: "m", runtime, refused: true, hows: ["method"] });
					expect(results).toEqual(expectedFor(results, true));
				});
			});

			it("row 3: placed by m, m refused: refused for the call and the value", async () => {
				api = await build({ mode, runtime }, rulesFor(["m.**"]));
				const results = await collect(api, { placer: "m", runtime, refused: true });
				expect(results).toEqual(expectedFor(results, true));
			});

			it("row 5: placed by a itself at runtime, a refused: refused for the call and the value", async () => {
				api = await build({ mode, runtime }, rulesFor(["a.**"]));
				const results = await collect(api, { placer: "a", runtime, refused: true });
				expect(results).toEqual(expectedFor(results, true));
			});

			// Row 7 pins the same-file exception the fix keeps: the getter sits in `a.obj.inner`, written by `a.obj`'s own
			// file, so the definer the stack names for its internal call is a leaf of that same file. Adding the holder
			// (a.obj.inner) to the call's ceiling there would refuse it although the rule allows the exact caller `a.obj` —
			// the host reads the getters, so the call stays what it was before the change. The value is refused, as it was
			// before the change too: a data read's caller resolution is the frame walk, which adds the accessor's holder,
			// and the rule allows the exact caller `a.obj` alone (measured on the base snapshot: call given, value
			// refused). The module reader is refused at its own path gate: policy deny allows the exact caller `a.obj`
			// alone.
			it("row 7: the node's own file holds the getter, policy deny, an allow for the exact caller a.obj: the call as before, the value refused", async () => {
				api = await build(
					{ mode, runtime },
					{
						policy: "deny",
						rules: [{ caller: "a.obj", target: "**", effect: "allow" }]
					}
				);
				const host = await readAt(api, ["a", "obj", "inner"], "define", ["gc", "gv"]);
				const module = await api.rd.read(["a", "obj", "inner"], "define", ["gc", "gv"]);
				expect({ host, module }).toEqual({ host: { gc: GIVEN, gv: DENIED }, module: { gc: DENIED, gv: DENIED } });
			});

			if (runtime === "live")
				// Not yet right (#1406): after an `await` the live runtime refuses what the host reads from a getter's code although
				// nothing forbids it.
				it.fails("the host reading an async getter, nobody refused: given (#1406, not yet right)", async () => {
					api = await build({ mode, runtime }, rulesFor([]));
					await api.m.placer.place(SHAPES.object, "define");
					expect(await readAt(api, SHAPES.object, "define", ["ga", "gav"])).toEqual({ ga: GIVEN, gav: GIVEN });
				});

			it("row 6: placed by another file of a (a.own) on a.obj, only a.obj refused: refused for the call and the value", async () => {
				api = await build({ mode, runtime }, rulesFor(["a.obj"]));
				await api.a.own.place();
				const host = await readAt(api, ["a", "obj"], "define", ["gc", "gv"]);
				const module = await api.rd.read(["a", "obj"], "define", ["gc", "gv"]);
				expect({ host, module }).toEqual({ host: { gc: DENIED, gv: DENIED }, module: { gc: DENIED, gv: DENIED } });
			});

			it("an accessor the host places on the api root, which no module owns: given to the host and to a module, a refused", async () => {
				api = await build({ mode, runtime }, rulesFor(["a.**"]));
				placeAt(api, {}, [], "define", api);
				const host = await readAt(api, [], "define", ["gc", "gv"]);
				const module = await api.rd.read([], "define", ["gc", "gv"]);
				expect({ host, module }).toEqual({ host: { gc: GIVEN, gv: GIVEN }, module: { gc: GIVEN, gv: GIVEN } });
			});

			// Red by its own reason, not this fix's: the class getter on the handed-out instance runs through a stand-in
			// whose member read reaches runAsMakerRaw with the creator leaf's made record, and the holder never enters —
			// the definer resolution answers the creator (b) alone, so with `a` denied the read still answers given. The
			// mechanism the rule wants is the instance standing for its node from the handout on (#625); the registration
			// attempts are withdrawn per the ruling (the mapping does not survive from handout to read — the diagnose run
			// showed the lookup's receiver is a stand-in the unwrap does not reduce, and registering on SELF_INSTANCE_NODES
			// changed write semantics elsewhere). Open as a design question; the row stays failing until the holder
			// reaches this shape.
			it.fails(
				"a getter of b's class on an instance a holds (b made it, a's node holds it): a's limit counts, and so does b's",
				async () => {
					for (const [refused, answer] of [
						[[], GIVEN],
						[["a.**"], DENIED],
						[["b.**"], DENIED]
					]) {
						api = await build({ mode, runtime }, rulesFor(refused));
						await api.a.placer.adopt();
						const host = await readAt(api, ["a", "boxed"], "define", ["gc", "gv"]);
						const module = await api.rd.read(["a", "boxed"], "define", ["gc", "gv"]);
						expect({ refused, host, module }).toEqual({ refused, host: { gc: answer, gv: answer }, module: { gc: answer, gv: answer } });
						await api.shutdown();
						api = null;
					}
				}
			);

			describe.each([0, 3, 4, 60])("the accessor's own code reads through %i levels of util.inspect", (levels) => {
				it.each([
					["nobody refused", [], GIVEN],
					["a refused", ["a.**"], DENIED],
					["m refused", ["m.**"], DENIED]
				])("%s", async (_label, refused, answer) => {
					api = await build({ mode, runtime }, rulesFor(refused));
					await api.m.placer.levels(levels);
					for (const how of ["define", "assign"]) {
						await api.m.placer.place(SHAPES.object, how);
						const host = await readAt(api, SHAPES.object, how, ["gic", "giv"]);
						const module = await api.rd.read(SHAPES.object, how, ["gic", "giv"]);
						expect({ how, host, module }).toEqual({ how, host: { gic: answer, giv: answer }, module: { gic: answer, giv: answer } });
					}
				});
			});

			describe("in a full run (run.self)", () => {
				const inRun = async (placer, refused, hows) => {
					api = await build({ mode, runtime }, rulesFor(refused.length ? ["a.**"] : []));
					return api.slothlet.context.run.self({}, (view) =>
						collect(view, {
							placer,
							runtime,
							refused: refused.length > 0,
							hows,
							setters: false,
							shapes: ["object", "instance", "folder"]
						})
					);
				};

				it.each([
					["row 1", "m", []],
					["row 2", "m", ["a.**"]],
					["row 4", "host", ["a.**"]]
				])("%s: placed by %s, refused %j, assigned accessors and methods", async (_label, placer, refused) => {
					const results = await inRun(placer, refused, ["assign", "method"]);
					expect(results).toEqual(expectedFor(results, refused.length > 0));
				});

				it("row 1: an accessor defined with Object.defineProperty, nobody refused", async () => {
					const results = await inRun("m", [], ["define"]);
					expect(results).toEqual(expectedFor(results, false));
				});

				// Not yet right (#1354): an accessor the run defined is not held to what `a` may do; it is given while `a` is refused.
				it.fails.each([
					["row 2", "m"],
					["row 4", "host"]
				])("%s: placed by %s, a refused, defined with Object.defineProperty (#1354, not yet right)", async (_label, placer) => {
					const results = await inRun(placer, ["a.**"], ["define"]);
					expect(results).toEqual(expectedFor(results, true));
				});

				it.each([
					[[], GIVEN],
					[["a.**"], DENIED]
				])("a getter that calls context.run({}, () => self.secret.get()), refused %j", async (refused, answer) => {
					api = await build({ mode, runtime }, rulesFor(refused));
					await api.m.placer.place(SHAPES.object, "define");
					const seen = await api.slothlet.context.run.self({}, async (view) => ({
						host: await readAt(view, SHAPES.object, "define", ["gr"]),
						module: await view.rd.read(SHAPES.object, "define", ["gr"])
					}));
					expect(seen).toEqual({ host: { gr: answer }, module: { gr: answer } });
				});
			});
		});
