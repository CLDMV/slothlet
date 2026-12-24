/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-descriptor-self-host-flows.test.vitest.mjs
 *	@Date: 2026-12-20T06:58:46-08:00 (1797778726)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:48:27-08:00 (1798094907)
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

// The other root kinds the description answers for, as the plain function of each kind does: an arrow has no
// `prototype` member at all, a class's is non-writable, and a sloppy function is a plain function's again.
const KIND_SOURCES = {
	fn: ROOT_SOURCE,
	arrow: `export default () => "root";\nexport const helper = 1;\n`,
	cls: `export default class Root {\n\tm() {\n\t\treturn 1;\n\t}\n}\nexport const helper = 1;\n`,
	sloppy: `export default new Function("return 'root';");\nexport const helper = 1;\n`
};

// What each kind's own root answers for its `prototype`, read the way the rows read it: the first three letters are
// configurable, writable, enumerable, the last whether the described value is what `self.prototype` reads. A class
// root is described as a class node is, whose `prototype` is reported `configurable: true` on purpose
// (docs/PERMISSIONS.md line 330): { writable: false, enumerable: false, configurable: true }.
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
		`export const desc = () => R(() => {`,
		`\tconst held = D();`,
		`\treturn held === undefined ? "none" : [held.configurable, held.writable, held.enumerable, "value" in held, held.value === undefined].map((one) => String(one)[0]).join("");`,
		`});`,
		`export const describe = (prop) => R(() => {`,
		`\tconst held = Object.getOwnPropertyDescriptor(self, prop);`,
		`\treturn held === undefined ? "none" : "desc";`,
		`});`,
		`export const list = () => R(() => Object.keys(self).join(","));`,
		`export const leak = () => R(() => {`,
		`\tD().value.leaked = "yes";`,
		`\treturn self.prototype.leaked;`,
		`});`,
		`export const define = (descriptor) => R(() => {`,
		`\tconst ok = Reflect.defineProperty(self, "prototype", descriptor);`,
		`\treturn ok + " " + S() + " " + String(D()?.value?.mark);`,
		`});`,
		`export const held = () => ({`,
		`\tget shape() {`,
		`\t\treturn S();`,
		`\t},`,
		`\tget leak() {`,
		`\t\treturn leak();`,
		`\t},`,
		`\tdefine,`,
		`\tget mark() {`,
		`\t\treturn R(() => String(D()?.value?.mark) + "/" + String(self.prototype?.mark));`,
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
					expect(await api.slothlet.context.run({}, () => module.leak())).toBe("yes");
					expect(api.prototype?.leaked).toBeUndefined();
					expect(api.prototype?.mark).toBeUndefined();
					// The same through a getter the host holds and runs inside the flow.
					const holder = await module.held();
					expect(await api.slothlet.context.run({}, () => holder.leak)).toBe("yes");
					expect(api.prototype?.leaked).toBeUndefined();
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
					// What the reads answer after it is printed, not pinned: plain JavaScript answers `ffft`.
					const outside = await module.now();
					const inside = await api.slothlet.context.run({}, () => module.now());
					console.log("non-writable afterwards, outside a run:", outside, "| in a run:", inside);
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
					// described with its value withheld (docs/PERMISSIONS.md line 322) - the refusal of that one read
					// is no value, never a throw. In a call, and through a getter the host holds and runs, in a run, a
					// nested run and a partial scope.
					expect(await module.desc()).toBe("ftftt");
					const holder = await module.held();
					expect(await holder.desc).toBe("ftftt");
					expect(await api.slothlet.context.run({}, () => holder.desc)).toBe("ftftt");
					expect(await api.slothlet.context.run({}, () => api.slothlet.context.run({}, () => holder.desc))).toBe("ftftt");
					expect(await api.slothlet.context.scope({ context: {}, fn: () => holder.desc })).toBe("ftftt");
					// A call the deny refuses stays refused in a run; the read's refusal answers the description.
					expect(await api.slothlet.context.run({}, () => module.desc())).toMatch(/^ERR:PERMISSION_DENIED/);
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
					// Describing the member runs no getter of it: a description reads nothing, as on next - denied or not.
					expect(await module.describe("gated")).toBe("desc");
					expect(runs).toBe(0);
					// The listing answers as on next, the denied member beside the prototype and no getter run. What it
					// lists is printed, not pinned.
					const listed = await module.list();
					console.log("listing with a denied member beside the prototype:", listed, "| getter runs:", runs);
					expect(listed).not.toMatch(/^ERR:/);
					expect(runs).toBe(0);
				} finally {
					await api.shutdown();
				}
			});
		});
	}
);
