/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-self-host-flows.test.vitest.mjs
 *	@Date: 2026-12-20T06:58:46-08:00 (1797778726)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T08:43:31-08:00 (1798217011)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function root's `prototype` is described as the plain function's through every flow the host opens (#1739).
 * @description
 * Module code that the host runs inside a full-isolation `run()`, a full `scope()`, or a `run()` inside a `run()` reads
 * `self` as its definer, and the description it gets for the root's `prototype` answers as the plain function's
 * (`configurable: false`) — whether the flow read is the first one made through `self` anywhere or a read outside any
 * flow has already fixed the `prototype`, in which case the read must not throw the proxy `TypeError` the fixed
 * `prototype` refuses a conflicting description with. A partial `scope()`, an ordinary call, and the host's own api
 * answer the same way, and the keys and `has` inside a flow agree.
 *
 * Fixtures (written at run time): `<entry>/root.mjs` + `<entry>/mod/view.mjs`.
 *
 * @module tests/vitests/suites/core/prototype-descriptor-self-host-flows
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-descriptor-self-host-flows");

const ROOT_SOURCE = `export default function root() {\n\treturn "root";\n}\nexport const helper = 1;\n`;

// The function root's fixture also holds a plain function NODE (`util`), so a denied reader describes a function
// node's own `prototype` beside the root's.
const FN_SOURCE = `${ROOT_SOURCE}export const util = function u() {\n\treturn "u";\n};\n`;

// The other root kinds the description answers for, as the plain function of each kind does: an arrow has no
// `prototype` member at all, a class's is non-writable, and a sloppy function is a plain function's again.
const KIND_SOURCES = {
	fn: FN_SOURCE,
	arrow: `export default () => "root";\nexport const helper = 1;\n`,
	cls: `export default class Root {\n\tm() {\n\t\treturn 1;\n\t}\n}\nexport const helper = 1;\n`,
	sloppy: `export default new Function("return 'root';");\nexport const helper = 1;\n`
};

// What each kind's own root answers for its `prototype`, read the way the rows read it: the first three letters are
// configurable, writable, enumerable, the last whether the described value is what `self.prototype` reads. A class
// root is described as a class node is, whose `prototype` is reported `configurable: true` on purpose
// (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller"): { writable: false, enumerable: false, configurable: true }.
const KIND_SHAPES = { fn: "ftft", arrow: "none", cls: "tfft", sloppy: "ftft" };
// A module returning an object whose getter reads the root's `prototype` through `self`: the getter is code the
// module handed out, and the host runs it inside the flow it opened.
const viewSource = (entry) =>
	[
		`import { self } from "@cldmv/slothlet/${entry}";`,
		`export const view = () => ({`,
		`\tget desc() {`,
		`\t\tconst held = Object.getOwnPropertyDescriptor(self, "prototype");`,
		`\t\treturn held && { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable, hasValue: "value" in held, isRead: "value" in held ? held.value === self.prototype : undefined };`,
		`\t},`,
		`\tget keys() {`,
		`\t\treturn Reflect.ownKeys(self).includes("prototype");`,
		`\t},`,
		`\tget has() {`,
		`\t\treturn Reflect.has(self, "prototype");`,
		`\t}`,
		`});`,
		``
	].join("\n");

// The helpers the runs below use, a module's own code reading `self`: the shape `self` describes for the root's
// `prototype`, a write through the described value, a define of the member, and the same reads from a getter the
// host holds (runnable after the module call returned). Every answer is caught, so a row sees the refusal.
const kindModule = (entry) =>
	[
		`import { self } from "@cldmv/slothlet/${entry}";`,
		`const R = (f) => {`,
		`\ttry {`,
		`\t\treturn f();`,
		`\t} catch (error) {`,
		`\t\treturn "ERR:" + (error?.code ?? error?.name) + ":" + String(error?.message).slice(0, 60);`,
		`\t}`,
		`};`,
		`const D = () => Object.getOwnPropertyDescriptor(self, "prototype");`,
		`const S = () => R(() => {`,
		`\tconst held = D();`,
		`\treturn held === undefined ? "none" : [held.configurable, held.writable, held.enumerable, held.value === self.prototype].map((one) => String(one)[0]).join("");`,
		`});`,
		`export const now = () => S();`,
		`export const rawUtil = () => R(() => {`,
		`\tconst held = Object.getOwnPropertyDescriptor(self.util, "prototype");`,
		`\treturn held === undefined ? null : { value: "value" in held ? held.value : "no-value-key", writable: held.writable, enumerable: held.enumerable, configurable: held.configurable };`,
		`});`,
		`export const write = () => R(() => {`,
		`\tself.prototype.p = 1;`,
		`\treturn self.prototype.p;`,
		`});`,
		`export const assign = () => R(() => {`,
		`\tself.prototype = { mark: "assigned" };`,
		`\treturn S();`,
		`});`,
		`export const desc = () => R(() => {`,
		`\tconst held = D();`,
		`\treturn held === undefined ? "none" : [held.configurable, held.writable, held.enumerable, "value" in held, held.value === undefined].map((one) => String(one)[0]).join("");`,
		`});`,
		`export const describe = (prop) => R(() => {`,
		`\tconst held = Object.getOwnPropertyDescriptor(self, prop);`,
		`\treturn held === undefined ? "none" : "desc";`,
		`});`,
		`export const list = () => R(() => Object.keys(self).join(","));`,
		`export const writeThrough = () => R(() => {`,
		`\tD().value.written = "yes";`,
		`\treturn self.prototype.written;`,
		`});`,
		`export const define = (descriptor) => R(() => {`,
		`\tconst ok = Reflect.defineProperty(self, "prototype", descriptor);`,
		`\treturn ok + " " + S() + " " + String(D()?.value?.mark);`,
		`});`,
		`export const held = () => ({`,
		`\tget shape() {`,
		`\t\treturn S();`,
		`\t},`,
		`\tget desc() {`,
		`\t\treturn desc();`,
		`\t},`,
		`\tget writeThrough() {`,
		`\t\treturn writeThrough();`,
		`\t},`,
		`\tdefine,`,
		`\tget mark() {`,
		`\t\treturn R(() => String(D()?.value?.mark) + "/" + String(self.prototype?.mark));`,
		`\t},`,
		`\tget rawUtil() {`,
		`\t\treturn rawUtil();`,
		`\t},`,
		`\tget write() {`,
		`\t\treturn write();`,
		`\t},`,
		`\tget assign() {`,
		`\t\treturn assign();`,
		`\t}`,
		`});`,
		``
	].join("\n");

const entries = [
	{ entry: "runtime", runtime: "async" },
	{ entry: "runtime", runtime: "live" },
	{ entry: "runtime/async", runtime: "async" },
	{ entry: "runtime/live", runtime: "live" }
];
const modes = ["eager", "lazy"];

// What a reader answers for the root's `prototype`, as the plain function does (#1656): the value the member reads is
// the one the descriptor holds.
const shape = (holder) => {
	const held = Object.getOwnPropertyDescriptor(holder, "prototype");
	return (
		held && {
			writable: held.writable,
			enumerable: held.enumerable,
			configurable: held.configurable,
			hasValue: "value" in held,
			isRead: "value" in held ? held.value === holder.prototype : undefined
		}
	);
};

// What a plain function answers for its `prototype`, as the host's api does (#1656).
const PLAIN = { writable: true, enumerable: false, configurable: false, hasValue: true, isRead: true };

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const { entry } of entries) {
		const dir = path.join(ROOT, entry.replace("/", "-"));
		mkdirSync(path.join(dir, "mod"), { recursive: true });
		writeFileSync(path.join(dir, "root.mjs"), ROOT_SOURCE);
		writeFileSync(path.join(dir, "mod", "view.mjs"), viewSource(entry));
		for (const [kind, source] of Object.entries(KIND_SOURCES)) {
			const kindDir = path.join(ROOT, kind, entry.replace("/", "-"));
			mkdirSync(path.join(kindDir, "mod"), { recursive: true });
			writeFileSync(path.join(kindDir, "root.mjs"), source);
			writeFileSync(path.join(kindDir, "mod", "v.mjs"), kindModule(entry));
		}
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const start = (entry, mode, runtime) => slothlet({ base: path.join(ROOT, entry.replace("/", "-")), mode, runtime, silent: true });

// An instance on one of the root kinds' fixtures, with the rules the row asks for.
const startKind = (kind, entry, mode, runtime, rules) =>
	slothlet({
		base: path.join(ROOT, kind, entry.replace("/", "-")),
		mode,
		runtime,
		silent: true,
		...(rules ? { permissions: { mode: "on", policy: "allow", rules } } : {})
	});

// The holder a module handed out: the host reads its getter inside the flow it opens.
const holderOf = async (api) => {
	await api.helper;
	return api.mod.view();
};

describe.each(entries)(
	"a function root's prototype through self is the plain function's inside a flow the host opened ($entry, $runtime)",
	({ entry, runtime }) => {
		describe.each(modes)("%s", (mode) => {
			it("whatever flow reads it first, and as the keys and has agree", async () => {
				const api = await start(entry, mode, runtime);
				try {
					expect(shape(api)).toEqual(PLAIN);
					const holder = await holderOf(api);
					// The flow read is the first one made through `self` anywhere: it fixes the `prototype` the way the
					// root's own does, instead of describing it configurable.
					expect(await api.slothlet.context.run({}, () => holder.desc)).toEqual(PLAIN);
					expect(await api.slothlet.context.run({}, () => holder.keys)).toBe(true);
					expect(await api.slothlet.context.run({}, () => holder.has)).toBe(true);
					// A full `scope()` and a `run()` inside a `run()` answer the same, on the `prototype` now fixed.
					expect(await api.slothlet.context.scope({ context: {}, fn: () => holder.desc })).toEqual(PLAIN);
					expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => holder.desc))).toEqual(PLAIN);
					// The routes that always agreed still do.
					expect(await api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => holder.desc })).toEqual(PLAIN);
					expect(await holder.desc).toEqual(PLAIN);
				} finally {
					await api.shutdown();
				}
			});

			it("after a read outside any flow has fixed the prototype, and none of them throws", async () => {
				const api = await start(entry, mode, runtime);
				try {
					const holder = await holderOf(api);
					// The ordinary call fixes the `prototype` on the `self` the module's files read.
					expect(await holder.desc).toEqual(PLAIN);
					expect(await api.slothlet.context.run({}, () => holder.desc)).toEqual(PLAIN);
					expect(await api.slothlet.context.scope({ context: {}, fn: () => holder.desc })).toEqual(PLAIN);
					expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => holder.desc))).toEqual(PLAIN);
				} finally {
					await api.shutdown();
				}
			});

			// In lazy mode the module call itself loads inside the flow; an unawaited first call answering undefined is
			// documented (LIFECYCLE.md), so the row awaits the call before it reads.
			it("with the module called inside the flow, as the issue runs it", async () => {
				const api = await start(entry, mode, runtime);
				try {
					expect(await api.slothlet.context.run({}, async () => (await api.mod.view()).desc)).toEqual(PLAIN);
					expect(await api.slothlet.context.scope({ context: {}, fn: async () => (await api.mod.view()).desc })).toEqual(PLAIN);
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);

describe.each(entries)(
	"a function root's prototype is described as the reader's own root holds it ($entry, $runtime)",
	({ entry, runtime }) => {
		describe.each(modes)("%s", (mode) => {
			it("a write through the description's value in a run stays in the run", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					// The run defines its own `prototype` first, so there is a member of the run's own to write through;
					// the write then lands on that object and nowhere else.
					expect(await api.slothlet.context.run({}, () => module.define({ value: { mark: "def" } }))).toBe("true ftft def");
					expect(await api.slothlet.context.run({}, () => module.writeThrough())).toBe("yes");
					expect(api.prototype?.written).toBeUndefined();
					expect(api.prototype?.mark).toBeUndefined();
					// The same through a getter the host holds and runs inside the flow.
					const holder = await module.held();
					expect(await api.slothlet.context.run({}, () => holder.writeThrough)).toBe("yes");
					expect(api.prototype?.written).toBeUndefined();
				} finally {
					await api.shutdown();
				}
			});

			it("a prototype the run defined is the one described, and the instance's own is described outside the run", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					expect(await api.slothlet.context.run({}, () => module.define({ value: { mark: "def" } }))).toBe("true ftft def");
					expect(api.prototype?.mark).toBeUndefined();
					// A read outside any run describes the instance's own root again.
					expect(await module.now()).toBe("ftft");
					// A later run defines its own again, after the member was described once.
					expect(await api.slothlet.context.run({}, () => module.define({ value: { mark: "def2" } }))).toBe("true ftft def2");
				} finally {
					await api.shutdown();
				}
			});

			it("the host replaces api.prototype while a run is open: the run still describes its own", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					api.prototype = { mark: "start" };
					let go;
					const gate = new Promise((done) => (go = done));
					const inRun = api.slothlet.context.run({}, async () => {
						await holder.shape;
						await gate;
						return holder.mark;
					});
					api.prototype = { mark: "later" };
					go();
					// The host set `start` before the run opened: the run's snapshot holds it, and `later`, set while
					// the run was open, is not seen in it.
					expect(await inRun).toBe("start/start");
					// Outside the run the host's own replacement is the one described.
					expect(await holder.mark).toBe("later/later");
				} finally {
					await api.shutdown();
				}
			});

			it("desc.value is self.prototype in a module call in a run, before and after the member was described once", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					expect(await api.slothlet.context.run({}, async () => (await module.now()) + "," + (await module.now()))).toBe("ftft,ftft");
					// A read outside any run describes the member once; the run's answer after it is the same.
					expect(await module.now()).toBe("ftft");
					expect(await api.slothlet.context.run({}, () => module.now())).toBe("ftft");
				} finally {
					await api.shutdown();
				}
			});

			it("the host making the prototype non-writable afterwards is refused, and a plain read through self does not throw", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					expect(await module.now()).toBe("ftft");
					let refused = "no-throw";
					try {
						Object.defineProperty(api, "prototype", { writable: false });
					} catch (error) {
						refused = "THROW:" + (error?.code ?? error?.name);
					}
					// Plain JavaScript lets a function's `prototype` (writable, not configurable) become non-writable.
					expect(refused).toBe("no-throw");
					// What the reads answer after it is not pinned here: plain JavaScript answers `ffft`.
					const outside = await module.now();
					const inside = await api.slothlet.context.run({}, () => module.now());
					expect(outside).not.toMatch(/^ERR:/);
					expect(inside).not.toMatch(/^ERR:/);
				} finally {
					await api.shutdown();
				}
			});

			it.each(Object.keys(KIND_SOURCES))("a %s root answers as its own plain function does", async (kind) => {
				const api = await startKind(kind, entry, mode, runtime);
				try {
					const module = await api.mod.v;
					expect(await module.now()).toBe(KIND_SHAPES[kind]);
					// The host's api answers the same, and a run's own read with it.
					expect(await api.slothlet.context.run({}, () => module.now())).toBe(KIND_SHAPES[kind]);
				} finally {
					await api.shutdown();
				}
			});

			it("a second instance answers its own, and a nested run after a change still describes its own", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				const second = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const secondModule = await second.mod.v;
					expect(await module.now()).toBe("ftft");
					expect(await secondModule.now()).toBe("ftft");
					// The host replaces the first instance's prototype; the nested run still describes its own, and the
					// second instance is untouched.
					api.prototype = { mark: "new" };
					expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => module.now()))).toBe("ftft");
					expect(await secondModule.now()).toBe("ftft");
					const holder = await module.held();
					expect(await holder.mark).toBe("new/new");
				} finally {
					await api.shutdown();
					await second.shutdown();
				}
			});

			it("a denied reader reads the member refused and describes it with its value withheld", async () => {
				// A read of the root function's own `prototype` is decided as a call of the root node is, at the root's
				// own path; no rule names the root by itself, so `**` is the target that covers it.
				const api = await startKind("fn", entry, mode, runtime, [{ caller: "mod.**", target: "**", effect: "deny" }]);
				try {
					const module = await api.mod.v;
					// The module's own read of the member is refused, in a call and in a run.
					expect(await module.now()).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(await api.slothlet.context.run({}, () => module.now())).toMatch(/^ERR:PERMISSION_DENIED/);
					// The description is not: under a deny on the member the read is refused and the description is
					// described with its value withheld (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller") - the refusal of that one read
					// is no value, never a throw. In a call, and through a getter the host holds and runs, in a run, a
					// nested run and a partial scope.
					expect(await module.desc()).toBe("ftftt");
					const holder = await module.held();
					expect(await holder.desc).toBe("ftftt");
					expect(await api.slothlet.context.run({}, () => holder.desc)).toBe("ftftt");
					expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => holder.desc))).toBe("ftftt");
					expect(await api.slothlet.context.scope({ context: {}, fn: () => holder.desc })).toBe("ftftt");
					// A call in a run goes through, and its description answers the same with the value withheld, as it
					// does outside a run: the read is refused, the description is not (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller").
					expect(await api.slothlet.context.run({}, () => module.desc())).toBe("ftftt");
				} finally {
					await api.shutdown();
				}
			});

			it("a denied reader describes a function node's own prototype with its value withheld", async () => {
				const api = await startKind("fn", entry, mode, runtime, [{ caller: "mod.**", target: "**", effect: "deny" }]);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller": a function's own `prototype` is described to a reader that may not
					// read it with its value withheld, exactly this form - outside a run, and in one.
					expect(await module.rawUtil()).toStrictEqual({ value: undefined, writable: true, enumerable: false, configurable: false });
					expect(await api.slothlet.context.run({}, () => holder.rawUtil)).toStrictEqual({
						value: undefined,
						writable: true,
						enumerable: false,
						configurable: false
					});
				} finally {
					await api.shutdown();
				}
			});

			it("a denied reader's definition of the member answers the denial, an allowed one's the refusal", async () => {
				const api = await startKind("fn", entry, mode, runtime, [{ caller: "mod.**", target: "**", effect: "deny" }]);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// A denied reader's definition answers the denial, outside a run and in one.
					expect(await module.define({ value: { mark: "denied" } })).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(await api.slothlet.context.run({}, () => holder.define({ value: { mark: "denied" } }))).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(api.prototype?.mark).toBeUndefined();
				} finally {
					await api.shutdown();
				}
				// Beside it an allowed reader's definition the fixed form can't stand for is refused, not denied: the
				// member's `prototype` is not configurable, so the definition answers `false`.
				const plain = await startKind("fn", entry, mode, runtime);
				try {
					const module = await plain.mod.v;
					expect(await module.define({ value: { mark: "kept" }, configurable: true })).toMatch(/^false /);
				} finally {
					await plain.shutdown();
				}
			});

			it("a getter's plain write of the member in a run stays in the run", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// A getter the host holds and runs inside the flow writes through `self.prototype` plainly: the
					// write lands on the run's own, and the instance's own is untouched.
					expect(await api.slothlet.context.run({}, () => holder.write)).toBe(1);
					expect(api.prototype?.p).toBeUndefined();
					// Outside the run the instance's own is the one written, as an ordinary write is.
					expect(await holder.write).toBe(1);
					expect(api.prototype?.p).toBe(1);
				} finally {
					await api.shutdown();
				}
			});

			it("a plain assignment of the member in a run is refused as a reserved key", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// A write through a run's `self` refuses a reserved key (docs/CONTEXT-PROPAGATION.md, "Full Isolation (Default)"); nothing lands anywhere.
					expect(await api.slothlet.context.run({}, () => holder.assign)).toMatch(/^ERR:LOOSE_SET_RESERVED_KEY/);
					expect(api.prototype?.mark).toBeUndefined();
					expect(await module.now()).toBe("ftft");
				} finally {
					await api.shutdown();
				}
			});

			it("the host replaced the member before a run: read, description and read again are one object, in and out", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					api.prototype = { mark: "before" };
					// Outside the run: the read and the description hold the same object, and a read again does too.
					expect(await module.now()).toBe("ftft");
					expect(await module.desc()).toBe("ftftf");
					expect(await holder.mark).toBe("before/before");
					// In a run: the run's snapshot of the host's replacement is described, and a read again is the
					// same object.
					expect(await api.slothlet.context.run({}, () => holder.mark)).toBe("before/before");
					expect(await api.slothlet.context.run({}, () => holder.shape)).toBe("ftft");
				} finally {
					await api.shutdown();
				}
			});

			it("a description outside a run and one inside it answer the same, in both orders", async () => {
				const api = await startKind("fn", entry, mode, runtime);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// A description outside a run first, then one inside it: the member was described once, and the
					// run's own description of it does not throw and answers the same.
					expect(await module.desc()).toBe("ftftf");
					expect(await api.slothlet.context.run({}, () => holder.desc)).toBe("ftftf");
				} finally {
					await api.shutdown();
				}
				const second = await startKind("fn", entry, mode, runtime);
				try {
					const secondModule = await second.mod.v;
					const secondHolder = await secondModule.held();
					// The other way round: a description inside a run first, then one outside it.
					expect(await second.slothlet.context.run({}, () => secondHolder.desc)).toBe("ftftf");
					expect(await secondModule.desc()).toBe("ftftf");
				} finally {
					await second.shutdown();
				}
			});

			it.each(["cls", "arrow"])("a %s root's own prototype is described as its own, denied or not", async (kind) => {
				// What each kind's own description answers: a class's is non-writable and reported configurable on
				// purpose (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller"), an arrow has no `prototype` member at all. Under a deny the
				// kind whose own `prototype` is the fixed one has it described with its value withheld, and a class's
				// or an arrow's, which is not that one, is not described at all, as any member the reader may not
				// read is not (#1739).
				const shapes = { cls: "tfftf", arrow: "none" };
				const deniedShapes = { cls: "none", arrow: "none" };
				const denied = await startKind(kind, entry, mode, runtime, [{ caller: "mod.**", target: "**", effect: "deny" }]);
				try {
					const module = await denied.mod.v;
					const holder = await module.held();
					expect(await module.desc()).toBe(deniedShapes[kind]);
					expect(await holder.desc).toBe(deniedShapes[kind]);
					expect(await denied.slothlet.context.run({}, () => holder.desc)).toBe(deniedShapes[kind]);
				} finally {
					await denied.shutdown();
				}
				const plain = await startKind(kind, entry, mode, runtime);
				try {
					const module = await plain.mod.v;
					const holder = await module.held();
					expect(await module.desc()).toBe(shapes[kind]);
					expect(await holder.desc).toBe(shapes[kind]);
					expect(await plain.slothlet.context.run({}, () => holder.desc)).toBe(shapes[kind]);
				} finally {
					await plain.shutdown();
				}
			});

			it("under a deny on writes the description stands and its value's write is refused as the plain write is", async () => {
				const api = await startKind("fn", entry, mode, runtime, [{ caller: "mod.**", target: "**:write", effect: "deny" }]);
				try {
					const module = await api.mod.v;
					const holder = await module.held();
					// The read is not refused, so the description is the member's own. The write through its value
					// and the plain write are one write at the member's path, refused alike, outside a run and in
					// one (#1739).
					expect(await module.desc()).toBe("ftftf");
					expect(await holder.desc).toBe("ftftf");
					expect(await holder.writeThrough).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(await holder.write).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(await api.slothlet.context.run({}, () => holder.writeThrough)).toMatch(/^ERR:PERMISSION_DENIED/);
					expect(await api.slothlet.context.run({}, () => holder.write)).toMatch(/^ERR:PERMISSION_DENIED/);
				} finally {
					await api.shutdown();
				}
			});

			it("describing a member of the root through self runs no getter of it, and a listing answers beside a denied member", async () => {
				let runs = 0;
				const api = await startKind("fn", entry, mode, runtime, [{ caller: "mod.**", target: "gated", effect: "deny" }]);
				try {
					Object.defineProperty(api, "gated", {
						get: () => {
							runs++;
							return 1;
						},
						enumerable: true,
						configurable: true
					});
					const module = await api.mod.v;
					// Describing the member runs no getter of it: a description reads nothing, as describing an accessor of a plain object runs nothing - denied or not.
					expect(await module.describe("gated")).toBe("desc");
					expect(runs).toBe(0);
					// The listing answers, the denied member beside the prototype, and runs no getter. What it lists is not
					// pinned here.
					const listed = await module.list();
					expect(listed).not.toMatch(/^ERR:/);
					expect(runs).toBe(0);
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);

// What a view answers about its `prototype`, in the order plain JavaScript gives for the same operations on a function.
const definitions = (holder) => ({
	configurable: Reflect.defineProperty(holder, "prototype", { configurable: true }),
	removed: Reflect.deleteProperty(holder, "prototype"),
	after: shape(holder)
});

describe.each(entries)(
	"a function root's prototype through the run's own view is the plain function's ($entry, $runtime)",
	({ entry, runtime }) => {
		describe.each(modes)("%s", (mode) => {
			it("through run.self, a nested one and scope({ self: true })", async () => {
				const api = await start(entry, mode, runtime);
				try {
					const { run, scope } = api.slothlet.context;
					expect(await run.self({}, (view) => shape(view))).toEqual(PLAIN);
					expect(await run.self({}, () => run.self({}, (view) => shape(view)))).toEqual(PLAIN);
					expect(await scope({ context: {}, self: true, fn: (view) => shape(view) })).toEqual(PLAIN);
					// Partial isolation hands the same view's answer.
					expect(await scope({ context: {}, self: true, isolation: "partial", fn: (view) => shape(view) })).toEqual(PLAIN);
				} finally {
					await api.shutdown();
				}
			});

			it("after the host changed it, and it is defined and removed as a function's is", async () => {
				const api = await start(entry, mode, runtime);
				try {
					api.prototype.seed = "start";
					const answers = await api.slothlet.context.run.self({}, (view) => {
						api.prototype = { seed: "new" };
						return { before: shape(view), seed: view.prototype.seed, ...definitions(view) };
					});
					expect(answers).toEqual({ before: PLAIN, seed: "start", configurable: false, removed: false, after: PLAIN });
				} finally {
					await api.shutdown();
				}
			});

			it("a write through it stays in the run, and a read-only definition of the fixed form is refused without a throw", async () => {
				const api = await start(entry, mode, runtime);
				try {
					const answers = await api.slothlet.context.run.self({}, (view) => {
						const before = shape(view);
						view.prototype.p = 1;
						const written = view.prototype.p;
						// The form refuses it, as `self` does in every other flow (a plain function takes it).
						const readOnly = Reflect.defineProperty(view, "prototype", { writable: false });
						return { before, written, readOnly, after: shape(view) };
					});
					expect(answers).toEqual({ before: PLAIN, written: 1, readOnly: false, after: PLAIN });
					expect(api.prototype.p).toBeUndefined();
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);
