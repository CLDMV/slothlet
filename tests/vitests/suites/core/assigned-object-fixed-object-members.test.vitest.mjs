/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/assigned-object-fixed-object-members.test.vitest.mjs
 *	@Date: 2026-12-18T09:00:00-08:00 (1797613200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:23:34-08:00 (1797665014)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Object-valued fixed members of an assigned object stay under the permission rules, and the view of a run and the node describe them as plain JS does.
 * @description
 * A read-only, non-configurable member holding an object is read, described and listed under the rules while the permission system is on;
 * a member the rules deny is not handed out and the host's object is not written through it. A writable, non-configurable member is fixed
 * read-only through a run's view as plain JS allows, and an accessor member is described with the node's getter, not the object's own.
 *
 * Fixture (written at run time): `ns/file.mjs` and `ops.mjs`, whose leaves read the node through `self`.
 *
 * @module tests/vitests/suites/core/assigned-object-fixed-object-members
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "assigned-object-fixed-object-members");
const BASE = path.join(ROOT, "api");

const SUMMARY = pathToFileURL(path.join(ROOT, "lib", "summary.mjs")).href;

const SUMMARY_SOURCE = `import util from "node:util";

const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

export function summary(box) {
	return {
		read: attempt(() => box.sec.x),
		described: attempt(() => Object.getOwnPropertyDescriptor(box, "sec").value.x),
		keys: attempt(() => Object.keys(box)),
		json: attempt(() => JSON.stringify(box)),
		spread: attempt(() => ({ ...box }).sec.x),
		clone: attempt(() => structuredClone(box).sec.x),
		inspected: attempt(() => util.inspect(box, { depth: 3 }).includes("x: 1"))
	};
}

export const steps = (target) => {
	const out = {};
	const shape = (held) => (held === undefined ? null : { value: held.value, writable: held.writable, enumerable: held.enumerable, configurable: held.configurable });
	out.before = attempt(() => shape(Object.getOwnPropertyDescriptor(target, "w")));
	out.define = attempt(() => Reflect.defineProperty(target, "w", { writable: false }));
	out.after = attempt(() => shape(Object.getOwnPropertyDescriptor(target, "w")));
	out.again = attempt(() => Reflect.defineProperty(target, "w", { writable: false }));
	out.write = attempt(() => {
		target.w = 5;
		return target.w;
	});
	out.deleted = attempt(() => delete target.w);
	out.last = attempt(() => shape(Object.getOwnPropertyDescriptor(target, "w")));
	return out;
};
`;

const OPS_SOURCE = `import { self } from "@cldmv/slothlet/runtime";
import { summary } from "${SUMMARY}";

export async function allowed() {
	return summary(await self.ns.box);
}

export function take(node) {
	return summary(node);
}

const attempt = (fn) => {
	try {
		return { ok: fn() };
	} catch (error) {
		return { threw: error.constructor.name };
	}
};

export async function deny() {
	return probe();
}

export async function allow() {
	return probe();
}

async function probe() {
	const node = await self.ns.holder;
	return attempt(() => Object.getOwnPropertyDescriptor(node, "g").get());
}

export async function stash() {
	const node = await self.ns.holder;
	return { getter: Object.getOwnPropertyDescriptor(node, "g").get };
}

export async function reach() {
	const box = await self.ns.box;
	return {
		read: attempt(() => box.sec.x),
		described: attempt(() => Object.getOwnPropertyDescriptor(box, "sec")?.value?.x),
		describedAll: attempt(() => Object.getOwnPropertyDescriptors(box).sec?.value?.x),
		entries: attempt(() => Object.entries(box).find(([key]) => key === "sec")?.[1]?.x),
		json: attempt(() => JSON.stringify(box)),
		keys: attempt(() => Object.keys(box)),
		spread: attempt(() => ({ ...box }).sec?.x),
		write: attempt(() => {
			const held = Object.getOwnPropertyDescriptor(box, "sec")?.value;
			if (held) held.x = 99;
			return held === undefined ? "none" : "held";
		}),
		writeThrough: attempt(() => {
			box.sec.x = 99;
			return "wrote";
		})
	};
}
`;

mkdirSync(path.join(ROOT, "lib"), { recursive: true });
writeFileSync(path.join(ROOT, "lib", "summary.mjs"), SUMMARY_SOURCE);
const { summary, steps } = await import(SUMMARY);

beforeAll(() => {
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(path.join(BASE, "ns", "file.mjs"), `export default { held: { a: 1 } };\n`);
	writeFileSync(path.join(BASE, "ops.mjs"), OPS_SOURCE);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Assert that what a denied caller reached holds nothing of the host's object and wrote nothing to it.
 * @param {object} seen - The answers of `ops.reach`.
 * @param {string} kind - The rule: `"member"`, `"object"`, `"leaf"` or `"write"`.
 * @param {object} orig - The host's object.
 * @returns {void}
 */
function expectNoLeak(seen, kind, orig) {
	const leaked = (answer) => answer.ok === 1 || answer.ok === 99;
	if (kind !== "write") {
		expect(leaked(seen.read)).toBe(false);
		expect(leaked(seen.described)).toBe(false);
		expect(leaked(seen.describedAll)).toBe(false);
		expect(leaked(seen.entries)).toBe(false);
		expect(leaked(seen.spread)).toBe(false);
		expect(typeof seen.json.ok === "string" && seen.json.ok.includes('"x":1')).toBe(false);
	}
	expect(seen.write.ok === "held" && kind !== "write" ? "handed" : "ok").toBe("ok");
	expect(seen.writeThrough.ok).toBeUndefined();
	expect(orig.sec.x).toBe(1);
}

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const denyRules = {
	member: [{ caller: "ops.**", target: "ns.box.sec", effect: "deny" }],
	object: [{ caller: "ops.**", target: "ns.box.**", effect: "deny" }],
	leaf: [{ caller: "ops.reach", target: "ns.box.sec", effect: "deny" }],
	write: [{ caller: "ops.**", target: "ns.box.sec.**:write", effect: "deny" }]
};

/**
 * @param {string} permission - `"off"`, `"on"` or `"disabled"`.
 * @param {object[]} [rules] - Rules added while on.
 * @returns {object} The options.
 */
function permissionOptions(permission, rules = []) {
	if (permission === "on")
		return {
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "capability:code", effect: "allow" }, ...rules] }
		};
	if (permission === "disabled") return { permissions: { mode: "disabled" } };
	return {};
}

describe.each(configs)("object-valued fixed members of an assigned object ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	describe("a denied object member", () => {
		describe.each(Object.keys(denyRules))("rule on the %s", (kind) => {
			it("is not read, described, listed or written through, and the host's object stays as it was", async () => {
				const orig = {};
				Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...permissionOptions("on", denyRules[kind]) });
				api.ns.box = orig;
				expectNoLeak(await api.ops.reach(), kind, orig);
			});
		});

		it.each(["off", "disabled"])("is read as plain JS reads it with permissions %s", async (permission) => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...permissionOptions(permission) });
			api.ns.box = orig;
			const seen = await api.ops.reach();
			expect(seen.read).toEqual({ ok: 1 });
			expect(seen.described).toEqual({ ok: 1 });
		});
	});

	describe.each(["off", "on", "disabled"])("permissions %s", (permission) => {
		it("fixes a writable, non-configurable member read-only through a run's view", async () => {
			const orig = {};
			Object.defineProperty(orig, "w", { value: 1, writable: true, enumerable: true });
			const twin = {};
			Object.defineProperty(twin, "w", { value: 1, writable: true, enumerable: true });
			const plain = Reflect.defineProperty(twin, "w", { writable: false });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.wbox = orig;
			const answer = await api.slothlet.context.run.self({}, async (view) => {
				try {
					return { ok: Reflect.defineProperty(await view.ns.wbox, "w", { writable: false }) };
				} catch (error) {
					return { threw: error.constructor.name };
				}
			});
			expect(answer).toEqual({ ok: plain });
		});

		it("fixes a writable, non-configurable member read-only through the node", async () => {
			const orig = {};
			Object.defineProperty(orig, "w", { value: 1, writable: true, enumerable: true });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.wbox = orig;
			const node = await api.ns.wbox;
			expect(Reflect.defineProperty(node, "w", { writable: false })).toBe(true);
			expect(Object.getOwnPropertyDescriptor(node, "w")).toMatchObject({ writable: false, configurable: false, value: 1 });
		});

		it("describes an accessor member with the node's getter, not the object's own", async () => {
			const orig = {};
			const getter = function () {
				return 7;
			};
			Object.defineProperty(orig, "g", { get: getter, enumerable: true });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.gbox = orig;
			const node = await api.ns.gbox;
			expect(Object.getOwnPropertyDescriptor(node, "g").get === getter).toBe(false);
			expect(node.g).toBe(7);
			const inRun = await api.slothlet.context.run.self({}, async (view) => {
				const held = Object.getOwnPropertyDescriptor(await view.ns.gbox, "g");
				return { same: held.get === getter, value: (await view.ns.gbox).g };
			});
			expect(inRun).toEqual({ same: false, value: 7 });
		});
	});

	describe("a member held while the permission system is off, then the system is switched on", () => {
		it.each(Object.keys(denyRules))("is not read, described, listed or written through under a rule on the %s", async (kind) => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			api.ns.box = orig;
			const node = await api.ns.box;
			expect(node.sec.x).toBe(1);
			expect(Object.getOwnPropertyDescriptor(node, "sec").value.x).toBe(1);
			api.slothlet.permissions.rules.add({ caller: "**", target: "capability:code", effect: "allow" });
			for (const rule of denyRules[kind]) api.slothlet.permissions.rules.add(rule);
			api.slothlet.permissions.control.mode("on");
			api.slothlet.permissions.control.gating.read(true);
			expectNoLeak(await api.ops.reach(), kind, orig);
		});

		it("still reads for a caller no rule denies", async () => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			api.ns.box = orig;
			expect((await api.ns.box).sec.x).toBe(1);
			api.slothlet.permissions.rules.add({ caller: "**", target: "capability:code", effect: "allow" });
			api.slothlet.permissions.control.mode("on");
			api.slothlet.permissions.control.gating.read(true);
			expect((await api.ops.allowed()).read).toEqual({ ok: 1 });
		});
	});

	describe("a member held while the permission system is off, read gating on from the config", () => {
		it.each(Object.keys(denyRules))("is not read, described, listed or written through under a rule on the %s", async (kind) => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "off" } });
			api.ns.box = orig;
			const node = await api.ns.box;
			expect(node.sec.x).toBe(1);
			expect(Object.getOwnPropertyDescriptor(node, "sec").value.x).toBe(1);
			api.slothlet.permissions.rules.add({ caller: "**", target: "capability:code", effect: "allow" });
			for (const rule of denyRules[kind]) api.slothlet.permissions.rules.add(rule);
			api.slothlet.permissions.control.mode("on");
			expectNoLeak(await api.ops.reach(), kind, orig);
		});
	});

	describe("a member held while the permission system is disabled, then the system is switched on", () => {
		it.each(["member", "object"])("is not read, described, listed, spread or written through under a rule on the %s", async (kind) => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "disabled" } });
			api.ns.box = orig;
			const node = await api.ns.box;
			expect(node.sec.x).toBe(1);
			expect(Object.getOwnPropertyDescriptor(node, "sec").value.x).toBe(1);
			api.slothlet.permissions.rules.add({ caller: "**", target: "capability:code", effect: "allow" });
			for (const rule of denyRules[kind]) api.slothlet.permissions.rules.add(rule);
			api.slothlet.permissions.control.mode("on");
			api.slothlet.permissions.control.gating.read(true);
			const seen = await api.ops.reach();
			expectNoLeak(seen, kind, orig);
			expect(seen.spread.threw).toBeUndefined();
			expect(seen.keys.threw).toBeUndefined();
			expect(seen.keys.ok).not.toContain("sec");
		});
	});

	describe("an accessor member's getter taken from the description, read by another module", () => {
		const rules = [
			{ caller: "**", target: "capability:code", effect: "allow" },
			{ caller: "ops.deny", target: "ns.holder.g", effect: "deny" }
		];
		const fresh = () => {
			const object = {};
			Object.defineProperty(object, "g", {
				get: function () {
					return 7;
				},
				enumerable: true
			});
			return object;
		};

		it.each([
			["the denied module describes first", ["deny", "allow"]],
			["the allowed module describes first", ["allow", "deny"]]
		])("%s: each module is answered as the module it is", async (_label, order) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules }
			});
			api.ns.holder = fresh();
			const seen = {};
			for (const who of order) seen[who] = await api.ops[who]();
			expect(seen.allow).toEqual({ ok: 7 });
			expect(seen.deny.ok).toBeUndefined();
			expect(seen.deny.threw).toBeDefined();
		});
	});

	describe("an accessor member's getter called by the host", () => {
		const rules = [
			{ caller: "**", target: "capability:code", effect: "allow" },
			{ caller: "ops.deny", target: "ns.holder.g", effect: "deny" }
		];
		const fresh = () => {
			const object = {};
			Object.defineProperty(object, "g", {
				get: function () {
					return 7;
				},
				enumerable: true
			});
			return object;
		};
		const start = async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
			api.ns.holder = fresh();
		};

		it("a denied module describes first, then the host describes and reads: the host reads 7", async () => {
			await start();
			const denied = await api.ops.deny();
			expect(denied.ok).toBeUndefined();
			expect(Object.getOwnPropertyDescriptor(api.ns.holder, "g").get()).toBe(7);
		});

		it("the allowed module stashes the getter, the host calls it: 7", async () => {
			await start();
			const { getter } = await api.ops.stash();
			expect(getter()).toBe(7);
		});

		it("the host describes first, a denied module calls it: refused", async () => {
			await start();
			expect(Object.getOwnPropertyDescriptor(api.ns.holder, "g").get()).toBe(7);
			const denied = await api.ops.deny();
			expect(denied.ok).toBeUndefined();
			expect(denied.threw).toBeDefined();
		});
	});

	describe("a write rule on the object with the permission system disabled", () => {
		it("does not hold: the object is written through as plain JS writes it", async () => {
			const orig = {};
			Object.defineProperty(orig, "sec", { value: { x: 1 }, enumerable: true });
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "disabled", rules: denyRules.write }
			});
			api.ns.box = orig;
			const seen = await api.ops.reach();
			expect(seen.writeThrough).toEqual({ ok: "wrote" });
			expect(orig.sec.x).toBe(99);
		});
	});

	describe.each(["off", "on", "disabled"])("an allowed reader of an object-valued fixed member, permissions %s", (permission) => {
		const fresh = () => {
			const object = {};
			Object.defineProperty(object, "sec", { value: { x: 1 }, enumerable: true });
			return object;
		};

		it.each(["api", "self", "run", "handed"])("reads, describes, serializes and copies it through %s as plain JS does", async (route) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.box = fresh();
			const twin = JSON.parse(JSON.stringify(summary(fresh())));
			let seen;
			if (route === "api") seen = summary(await api.ns.box);
			else if (route === "self") seen = await api.ops.allowed();
			else if (route === "handed") seen = await api.ops.take(await api.ns.box);
			else seen = await api.slothlet.context.run.self({}, async (view) => summary(await view.ns.box));
			expect(JSON.parse(JSON.stringify(seen))).toEqual(twin);
		});
	});

	describe.each(["off", "on", "disabled"])("a writable, non-configurable member fixed read-only, permissions %s", (permission) => {
		const fresh = () => {
			const object = {};
			Object.defineProperty(object, "w", { value: 1, writable: true, enumerable: true });
			return object;
		};

		it.each(["node", "run"])("is described, defined again, written and deleted as plain JS does through the %s", async (route) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			api.ns.wbox = fresh();
			const twin = JSON.parse(JSON.stringify(steps(fresh())));
			const seen =
				route === "node" ? steps(await api.ns.wbox) : await api.slothlet.context.run.self({}, async (view) => steps(await view.ns.wbox));
			expect(JSON.parse(JSON.stringify(seen))).toEqual(twin);
		});
	});

	describe.each(["off", "on", "disabled"])("an accessor member reading a private field, permissions %s", (permission) => {
		it("answers what the object's getter answers", async () => {
			class Holder {
				#v = 7;
				#set = 0;
				constructor() {
					Object.defineProperty(this, "g", {
						get: function () {
							return this.#v;
						},
						set: function (value) {
							this.#set = value;
						},
						enumerable: true
					});
				}
				get stored() {
					return this.#set;
				}
			}
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...permissionOptions(permission, [{ caller: "**", target: "ns.**", effect: "allow" }])
			});
			const held = new Holder();
			api.ns.holder = held;
			const node = await api.ns.holder;
			expect(node.g).toBe(7);
			expect(Object.getOwnPropertyDescriptor(node, "g").get.call(node)).toBe(7);
			const inRun = await api.slothlet.context.run.self({}, async (view) => (await view.ns.holder).g);
			expect(inRun).toBe(7);
			node.g = 4;
			expect(held.stored).toBe(4);
		});
	});
});
