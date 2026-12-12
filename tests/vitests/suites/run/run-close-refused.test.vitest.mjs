/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-close-refused.test.vitest.mjs
 *	@Date: 2026-12-12T15:50:00-08:00 (1797119400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:50:00-08:00 (1797119400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing a data object inside a full-isolation run: what the run keeps, what it refuses, and what the instance holds (#1386).
 *
 * @description
 * A closing (`Object.freeze`, `Object.seal`, `Object.preventExtensions`, or a member defined with `configurable: false`, "fixed"
 * below) that module code or a run's view makes in a run with full isolation is kept by the run, or refused with `RUN_CLOSE_REFUSED`
 * where the run cannot keep it. It never reaches the instance's object, and it is never lost without an error. Plain JavaScript is
 * the reference: every expected answer is what the same operation does to a plain twin of the same kind.
 *
 * Reach: the module's `self`, a node it kept from before the run, an object a method returned, an object inheriting from a node, a
 * node handed to a module as an argument (the module's own, and the host's `api` node), the host's `api`, and the run's view. Kinds:
 * object, array, class instance, `Map`, `Set`, an object inside an object, a lone function file. Scope: a single run, a run with a tree
 * of its own, a nested run, and a nested run with a tree of its own in the inner or in the outer run. Eager and lazy, async and live,
 * permissions off and on.
 *
 * What every row checks: the closing call's answer and the object's state in the same call (through the object, the module's `self`,
 * a node kept from before, the run's view), the same through the next call, the outer run after a nested run, the instance during and
 * after the run, and that the app can still write the instance's object after the run.
 *
 * Fixture (written at run time): `data.mjs` holds the nodes and the leaves that act, `fns/` the function files, `extra/` the folder a
 * run mounts to get a tree of its own.
 * @module tests/vitests/suites/run/run-close-refused
 */

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-close-refused");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");

const REFUSED = "RUN_CLOSE_REFUSED";
const KINDS = ["obj", "arr", "inst", "map", "set", "deep", "fn"];
const OPS = ["freeze", "seal", "pe", "rpe", "fixed", "rfixed"];
const SCOPES = ["single", "tree", "nested", "nestedInnerTree", "nestedOuterTree"];
const MODULE_REACHES = ["self", "kept", "returned", "heir", "argself", "argapi"];
const ALL_REACHES = [...MODULE_REACHES, "api", "view"];
// Names each reach, scope and operation uses once, per kind.
const PER_KIND = ALL_REACHES.length * SCOPES.length * OPS.length;

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

class Klass {
	constructor() {
		this.x = 7;
	}
}
/** The plain twin of each kind: what the fixture's nodes hold. */
const TWIN = {
	obj: () => ({ x: 7 }),
	arr: () => [1, 2, 3],
	inst: () => new Klass(),
	map: () => new Map([["a", 1]]),
	set: () => new Set([1]),
	deep: () => ({ x: 7 }),
	fn: () => function twin() {}
};
/** What each operation does to a value. */
const APPLY = {
	freeze: (o) => Object.freeze(o),
	seal: (o) => Object.seal(o),
	pe: (o) => Object.preventExtensions(o),
	rpe: (o) => Reflect.preventExtensions(o),
	fixed: (o) => Object.defineProperty(o, "fx", { value: 5, configurable: false }),
	rfixed: (o) => Reflect.defineProperty(o, "fx", { value: 5, configurable: false })
};

/**
 * What a value shows of its closing.
 * @param {*} o - The value.
 * @returns {object} The state.
 */
function state(o) {
	const d = Reflect.getOwnPropertyDescriptor(o, "fx");
	return {
		ext: Object.isExtensible(o),
		frozen: Object.isFrozen(o),
		sealed: Object.isSealed(o),
		fx: d ? { value: d.value, cfg: d.configurable } : null
	};
}
/**
 * The same state without the fixed member's `configurable`, for the answers a later call gives (see the open question on
 * a fixed definition through `self` in a single run).
 * @param {object|null} s - The state.
 * @returns {object|null} Without it.
 */
const bare = (s) => (s === null || s === undefined ? s : { ...s, fx: s.fx === null ? null : { value: s.fx.value } });
const json = (value) => JSON.parse(JSON.stringify(value ?? null));
const codeOf = (error) => String(error?.code ?? error?.name ?? error);

const isBuiltin = (kind) => kind === "map" || kind === "set";
const isFixedOp = (op) => op === "fixed" || op === "rfixed";

/**
 * The state of a plain twin after an operation, or its refusal answer.
 * @param {string} kind - The kind.
 * @param {string} op - The operation.
 * @param {boolean} heir - Whether the operation is made on an object inheriting from the twin.
 * @returns {object} The state.
 */
function twinAfter(kind, op, heir = false) {
	const twin = TWIN[kind]();
	const target = heir ? Object.create(twin) : twin;
	APPLY[op](target);
	return state(target);
}

/**
 * What a row has to answer, by the table of the brief for #1386.
 * @param {{reach: string, op: string, kind: string, scope: string}} row - The row.
 * @returns {object} The expected answers (a member left out is not checked).
 */
function wanted({ reach, op, kind, scope }) {
	const open = state(TWIN[kind]());
	const closed = twinAfter(kind, op);
	const nested = scope.startsWith("nested");
	const fixed = isFixedOp(op);
	// A fixed member a nested run without a tree of its own cannot keep (a built-in's own copy keeps it).
	const cannotFix = fixed && scope === "nested" && !isBuiltin(kind);
	const refusedAct = { threw: REFUSED, ...open };
	const base = { error: null };
	const outer = nested ? { node: open, view: bare(open) } : undefined;
	const afterOpen = { ...open, write: true };
	switch (reach) {
		case "self":
		case "argself": {
			const refused = cannotFix;
			const shown = refused ? open : closed;
			return {
				...base,
				act: refused ? refusedAct : { threw: null, ...closed },
				next: { node: bare(shown), ref: null },
				view: bare(shown),
				inst: open,
				outer,
				after: afterOpen
			};
		}
		case "kept":
			return { ...base, act: refusedAct, next: { node: open, ref: open }, view: open, inst: open, outer, after: afterOpen };
		case "argapi":
			return { ...base, act: refusedAct, next: { node: open, ref: null }, view: open, inst: open, outer, after: afterOpen };
		case "returned": {
			const refused = fixed;
			return {
				...base,
				act: refused ? refusedAct : { threw: null, ...closed },
				next: { node: bare(refused ? open : closed), ref: null },
				after: { ...open, write: null }
			};
		}
		case "heir":
			return {
				...base,
				act: { threw: null, ...twinAfter(kind, op, true) },
				next: { node: open, ref: bare(twinAfter(kind, op, true)) },
				view: open,
				inst: open,
				outer,
				after: afterOpen
			};
		case "api":
			return { ...base, act: { threw: null, ...closed }, inst: closed, after: { ...closed, write: null } };
		case "view": {
			const refused = cannotFix;
			const shown = refused ? open : closed;
			return {
				...base,
				act: refused ? refusedAct : { threw: null, ...closed },
				next: { node: bare(shown), ref: null },
				view: bare(shown),
				inst: open,
				outer,
				after: afterOpen
			};
		}
		/* v8 ignore next 2 */
		default:
			throw new Error("unknown reach " + reach);
	}
}

/** Which answers each reach is held to. */
const FIELDS = {
	self: ["error", "act", "next", "view", "inst", "outer", "after"],
	argself: ["error", "act", "next", "view", "inst", "outer", "after"],
	kept: ["error", "act", "next", "view", "inst", "outer", "after"],
	argapi: ["error", "act", "next", "view", "inst", "outer", "after"],
	heir: ["error", "act", "next", "view", "inst", "outer", "after"],
	view: ["error", "act", "next", "view", "inst", "outer", "after"],
	returned: ["error", "act", "next", "after"],
	api: ["error", "act", "inst", "after"]
};

/**
 * Write the fixture.
 * @returns {void}
 */
function writeFixture() {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "fns"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	const exportsText = [];
	for (let n = 0; n < PER_KIND; n++) {
		exportsText.push(
			`export const obj${n} = { x: 7 };`,
			`export const arr${n} = [1, 2, 3];`,
			`export const inst${n} = new Klass();`,
			`export const map${n} = new Map([["a", 1]]);`,
			`export const set${n} = new Set([1]);`,
			`export const deep${n} = { inner: { x: 7 } };`
		);
		writeFileSync(path.join(BASE, "fns", `fn${n}.mjs`), `export default function fn${n}() {\n\treturn ${n};\n}\n`);
	}
	writeFileSync(
		path.join(BASE, "data.mjs"),
		[
			"import { self } from '@cldmv/slothlet/runtime';",
			"class Klass {",
			"\tconstructor() {",
			"\t\tthis.x = 7;",
			"\t}",
			"}",
			...exportsText,
			"export const preFrozen = Object.freeze({ x: 7 });",
			"const make = {",
			"\tobj: () => ({ x: 7 }),",
			"\tarr: () => [1, 2, 3],",
			"\tinst: () => new Klass(),",
			"\tmap: () => new Map([['a', 1]]),",
			"\tset: () => new Set([1]),",
			"\tdeep: () => ({ x: 7 }),",
			"\tfn: () => function made() {}",
			"};",
			"const pool = {};",
			"const held = {};",
			"const heirs = {};",
			"const OPS = {",
			"\tfreeze: (o) => Object.freeze(o),",
			"\tseal: (o) => Object.seal(o),",
			"\tpe: (o) => Object.preventExtensions(o),",
			"\trpe: (o) => Reflect.preventExtensions(o),",
			"\tfixed: (o) => Object.defineProperty(o, 'fx', { value: 5, configurable: false }),",
			"\trfixed: (o) => Reflect.defineProperty(o, 'fx', { value: 5, configurable: false })",
			"};",
			"const prefix = (name) => name.replace(/\\d+$/, '');",
			"const tgt = (name) => {",
			"\tconst p = prefix(name);",
			"\tconst base = p === 'fn' ? self.fns[name] : self.data[name];",
			"\treturn p === 'deep' ? base.inner : base;",
			"};",
			"const state = (o) => {",
			"\tconst d = Reflect.getOwnPropertyDescriptor(o, 'fx');",
			"\treturn { ext: Object.isExtensible(o), frozen: Object.isFrozen(o), sealed: Object.isSealed(o), fx: d ? { value: d.value, cfg: d.configurable } : null };",
			"};",
			"const fail = (error, o) => ({ threw: String(error?.code ?? error?.name ?? error), ...state(o) });",
			"export function take(name) {",
			"\treturn (pool[name] ??= make[prefix(name)]());",
			"}",
			"export function keep(name) {",
			"\theld[name] = tgt(name);",
			"\treturn true;",
			"}",
			"export function act(reach, op, name) {",
			"\tconst o = reach === 'self' ? tgt(name) : reach === 'kept' ? held[name] : reach === 'heir' ? (heirs[name] = Object.create(tgt(name))) : self.data.take(name);",
			"\ttry {",
			"\t\tOPS[op](o);",
			"\t} catch (error) {",
			"\t\treturn fail(error, o);",
			"\t}",
			"\treturn { threw: null, ...state(o) };",
			"}",
			"export function closeArg(op, o) {",
			"\ttry {",
			"\t\tOPS[op](o);",
			"\t} catch (error) {",
			"\t\treturn fail(error, o);",
			"\t}",
			"\treturn { threw: null, ...state(o) };",
			"}",
			"export function closeOwnArg(op, name) {",
			"\treturn self.data.closeArg(op, tgt(name));",
			"}",
			"export function peek(reach, name) {",
			"\tconst node = reach === 'returned' ? self.data.take(name) : tgt(name);",
			"\tconst ref = reach === 'kept' ? held[name] : reach === 'heir' ? heirs[name] : null;",
			"\treturn { node: state(node), ref: ref === null ? null : state(ref) };",
			"}",
			"export function closeKept(op, name) {",
			"\ttry {",
			"\t\tOPS[op](held[name]);",
			"\t} catch (error) {",
			"\t\treturn fail(error, held[name]);",
			"\t}",
			"\treturn { threw: null, ...state(held[name]) };",
			"}",
			"export function closePre(name) {",
			"\ttry {",
			"\t\tObject.freeze(held[name]);",
			"\t} catch (error) {",
			"\t\treturn String(error?.code ?? error?.name ?? error);",
			"\t}",
			"\treturn null;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "other.mjs"),
		[
			"import { self } from '@cldmv/slothlet/runtime';",
			"let held;",
			"export function keep(name) {",
			"\theld = self.data[name];",
			"\treturn true;",
			"}",
			"export function close() {",
			"\ttry {",
			"\t\tObject.freeze(held);",
			"\t} catch (error) {",
			"\t\treturn String(error?.code ?? error?.name ?? error);",
			"\t}",
			"\treturn null;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(path.join(EXTRA, "extra.mjs"), "export const mounted = { m: 1 };\n");
}

/**
 * The value at a node's path as the host reads it through `api` or a run's view.
 * @param {object} root - `api`, or a run's view.
 * @param {string} name - The node's name.
 * @returns {*} The value.
 */
function targetOf(root, name) {
	if (name.startsWith("fn")) return root.fns[name];
	if (name.startsWith("deep")) return root.data[name].inner;
	return root.data[name];
}

/**
 * Run one row and read what it shows.
 * @param {object} api - The instance.
 * @param {{reach: string, op: string, kind: string, scope: string, name: string}} row - The row.
 * @returns {Promise<object>} What it shows.
 */
async function observe(api, { reach, op, scope, name }) {
	const rec = { error: null, act: null, next: null, view: null, inst: null, outer: null, after: null };
	const run = api.slothlet.context.run;
	const addTree = () => api.slothlet.api.add("extra", EXTRA);
	const hostAct = (target) => {
		try {
			APPLY[op](target);
		} catch (error) {
			return { threw: codeOf(error), ...state(target) };
		}
		return { threw: null, ...state(target) };
	};
	const peekReach = reach === "argself" || reach === "argapi" || reach === "view" ? "self" : reach;
	const work = async (view) => {
		if (reach === "api") rec.act = hostAct(targetOf(api, name));
		else if (reach === "view") rec.act = hostAct(targetOf(view, name));
		else if (reach === "argapi") rec.act = json(await api.data.closeArg(op, targetOf(api, name)));
		else if (reach === "argself") rec.act = json(await api.data.closeOwnArg(op, name));
		else rec.act = json(await api.data.act(reach, op, name));
		if (reach === "api") {
			if (scope === "single" || scope === "nested") rec.inst = state(targetOf(api, name));
			return;
		}
		rec.next = json(await api.data.peek(peekReach, name));
		if (reach !== "returned") {
			rec.view = state(targetOf(view, name));
			// Once the run has a tree of its own, `api` answers from that tree: the instance is read after the run.
			if (scope === "single" || scope === "nested") rec.inst = state(targetOf(api, name));
		}
	};
	try {
		if (scope === "single" || scope === "tree") {
			await run.self({}, async (view) => {
				if (scope === "tree") await addTree();
				await work(view);
			});
		} else {
			await run.self({}, async (outerView) => {
				if (scope === "nestedOuterTree") await addTree();
				await run.self({}, async (view) => {
					if (scope === "nestedInnerTree") await addTree();
					await work(view);
				});
				if (reach !== "api" && reach !== "returned") {
					const outerPeek = json(await api.data.peek(peekReach, name));
					rec.outer = { node: outerPeek.node, view: bare(state(targetOf(outerView, name))) };
				}
			});
		}
	} catch (error) {
		rec.error = codeOf(error);
	}
	if (reach === "returned") {
		const after = await api.data.take(name);
		rec.after = { ...state(after), write: null };
	} else {
		const target = targetOf(api, name);
		const closed = !Reflect.isExtensible(target);
		let write = null;
		if (!closed) {
			try {
				target.w = 1;
				write = target.w === 1;
			} catch {
				write = false;
			}
		}
		rec.after = { ...state(target), write: reach === "api" ? null : write };
		// the write the check made is the check's own
		if (!closed) delete target.w;
	}
	// A view and an answer the reach does not report are left out.
	if (reach === "api") rec.after = { ...rec.after, write: null };
	// `next` and `view` of a later call do not carry the fixed member's `configurable`.
	if (rec.next !== null) rec.next = { node: bare(rec.next.node), ref: bare(rec.next.ref) };
	if (rec.view !== null) rec.view = bare(rec.view);
	return rec;
}

/**
 * Hand a row's names to the rows of a kind.
 * @returns {function(string): string} The next name of a kind.
 */
function namer() {
	const used = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
	return (kind) => {
		if (used[kind] >= PER_KIND) throw new Error("fixture holds no more " + kind);
		return kind + used[kind]++;
	};
}

beforeAll(() => writeFixture());
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("the plain answers each row is held to", () => {
	it("closing a plain twin answers what the table expects", () => {
		expect(twinAfter("obj", "freeze")).toEqual({ ext: false, frozen: true, sealed: true, fx: null });
		expect(twinAfter("obj", "pe")).toEqual({ ext: false, frozen: false, sealed: false, fx: null });
		expect(twinAfter("map", "pe")).toEqual({ ext: false, frozen: true, sealed: true, fx: null });
		expect(twinAfter("obj", "fixed")).toEqual({ ext: true, frozen: false, sealed: false, fx: { value: 5, cfg: false } });
	});
});

describe.each(CONFIGS)("a closing in a full-isolation run ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each([
		["permissions off", undefined],
		["permissions on", { mode: "on" }]
	])("%s", (_label, permissions) => {
		// Permissions on: the rows that need a module to write another's node (function files) are left to permissions off.
		if (permissions !== undefined && !(mode === "eager" && runtime === "async") && !(mode === "lazy" && runtime === "live")) return;
		let api;
		const nameOf = namer();
		const kinds = permissions === undefined ? KINDS : KINDS.filter((kind) => kind !== "fn");
		const reaches = ALL_REACHES;

		beforeAll(async () => {
			api = await slothlet({
				api: { mutations: { freeze: true } },
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.data;
			await api.fns;
		}, 120000);
		afterAll(async () => {
			await api?.slothlet.shutdown();
		});

		describe.each(reaches)("through %s", (reach) => {
			it.each(SCOPES)("%s", async (scope) => {
				const bad = [];
				let total = 0;
				for (const kind of kinds) {
					for (const op of OPS) {
						const name = nameOf(kind);
						if (kind === "fn") await api.fns[name];
						if (reach === "kept") await api.data.keep(name);
						const row = { reach, op, kind, scope, name };
						const got = await observe(api, row);
						const want = wanted({ ...row, kind: kind });
						const fields = FIELDS[reach].filter((f) => f !== "inst" || scope === "single" || scope === "nested");
						const gotPicked = Object.fromEntries(fields.map((f) => [f, got[f] ?? null]));
						const wantPicked = Object.fromEntries(fields.map((f) => [f, want[f] ?? null]));
						total++;
						if (!isDeepStrictEqual(gotPicked, wantPicked)) bad.push({ row: `${kind} ${op}`, got: gotPicked, want: wantPicked });
					}
				}
				expect({ total, bad: bad.length, first: bad.slice(0, 6) }).toEqual({ total, bad: 0, first: [] });
			}, 240000);
		});
	});
});

describe.each(CONFIGS)("closings the table does not cover ($mode, $runtime)", ({ mode, runtime }) => {
	let api;
	beforeAll(async () => {
		api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
		await api.data;
		await api.fns;
	}, 120000);
	afterAll(async () => {
		await api?.slothlet.shutdown();
	});

	it("a member fixed through self in a single run is fixed in the next call too", async () => {
		const read = await api.slothlet.context.run.self({}, async () => {
			await api.data.act("self", "fixed", "obj0");
			return json(await api.data.peek("self", "obj0"));
		});
		expect(read.node.fx).toEqual({ value: 5, cfg: false });
		expect(Object.getOwnPropertyDescriptor(api.data.obj0, "fx")).toBeUndefined();
	});

	it("closing again a node the instance closed before the run changes nothing and is let through", async () => {
		await api.data.keep("preFrozen");
		const code = await api.slothlet.context.run.self({}, async () => api.data.closePre("preFrozen"));
		expect(code).toBeNull();
		expect(Object.isFrozen(api.data.preFrozen)).toBe(true);
	});

	it("partial isolation shares the instance: a closing through self reaches it", async () => {
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			fn: async () => json(await api.data.act("self", "freeze", "obj1"))
		});
		expect(Object.isFrozen(api.data.obj1)).toBe(true);
	});

	it("a node the host held from before the run is the host's: closing it in the run reaches the instance", async () => {
		const held = api.data.obj2;
		await api.slothlet.context.run.self({}, async () => {
			Object.freeze(held);
		});
		expect(Object.isFrozen(api.data.obj2)).toBe(true);
	});

	it("a closing in a run on a node that is not loaded yet never reaches the instance and never throws a raw error", async () => {
		if (mode !== "lazy") return;
		const fresh = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true });
		try {
			await fresh.data.keep("fn5");
			const kept = await fresh.slothlet.context.run.self({}, async () => json(await fresh.data.closeKept("freeze", "fn5")));
			const through = await fresh.slothlet.context.run.self({}, async () => json(await fresh.data.act("self", "freeze", "fn6")));
			expect([kept.threw, through.threw].filter((code) => code === "TypeError")).toEqual([]);
			await fresh.fns;
			expect(Object.isExtensible(fresh.fns.fn5)).toBe(true);
			expect(Object.isExtensible(fresh.fns.fn6)).toBe(true);
		} finally {
			await fresh.slothlet.shutdown();
		}
	}, 60000);
});

describe.each(CONFIGS)("a module that may not write the node ($mode, $runtime)", ({ mode, runtime }) => {
	it("is refused by the permission rules, as before, and the instance stays open", async () => {
		const api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true, permissions: { mode: "on" } });
		try {
			await api.data;
			await api.other.keep("obj4");
			const code = await api.slothlet.context.run.self({}, async () => api.other.close());
			expect(code).not.toBeNull();
			expect(code).not.toBe(REFUSED);
			expect(Object.isExtensible(api.data.obj4)).toBe(true);
		} finally {
			await api.slothlet.shutdown();
		}
	}, 60000);
});
