/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-open-run.test.vitest.mjs
 *	@Date: 2026-12-27T23:56:00-08:00 (1798444560)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:26:08-08:00 (1798878368)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reference kept from before a run answers in the open run after a reload outside it (#1446).
 *
 * @description
 * A reference the host kept is the object itself, so it answers the reloaded value once the instance has loaded the folder,
 * in lazy mode as in eager; a read by path in the run answers the run's start. What a module kept through `self` answers as
 * the run's `self` does: its reads, its calls and its constructions answer the start in a full run, also in the body of a
 * function called through such a reference.
 *
 * @module tests/vitests/suites/lazy/reload-held-open-run
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const SOURCE = (mark) =>
	`export const mem = { mark: "${mark}", only${mark}: true };\nexport function f() {\n\treturn "${mark}";\n}\nf.mark = "${mark}";\nf.only${mark} = true;\nexport class K {\n\tconstructor() {\n\t\tthis.mark = "${mark}";\n\t}\n}\n`;
const KEEPER = `import { self } from "@cldmv/slothlet/runtime";
let mem, f, K, own;
export async function take() {
	await self.ns.m.mem;
	({ mem, f, K } = self.ns.m);
	own = self.keeper.again;
}
export const read = () => [mem.mark, f(), new K().mark, Object.getOwnPropertyDescriptor(mem, "mark").value, "only" + mem.mark in mem, Object.keys(mem).join()];
export const path = () => [self.ns.m.mem.mark, self.ns.m.f(), new self.ns.m.K().mark];
export const members = () => [self.ns.m.f.mark, Object.keys(self.ns.m.f).join(), "only1" in self.ns.m.f, "only2" in self.ns.m.f];
export const again = (more) => [f(), mem.mark, ...(more ? own(false) : []), f(), new K().mark];
export const twice = () => [...own(true), f()];
export const called = () => [self.ns.m.f(), f(), self.ns.m.f.mark];
`;
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("references kept from before a run, the folder reloaded outside it > $mode $runtime", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		if (root) rmSync(root, { recursive: true, force: true });
		api = root = null;
	});

	/**
	 * Keep the references, open the run, reload outside it, load the folder on the instance and read in the run.
	 * @param {string} isolation - The run's isolation.
	 * @param {boolean} nested - Whether the reads are made in a run opened in the run.
	 * @param {string|Function} reloaded - The path reloaded, or the change made outside the run in its place.
	 * @param {object} [permissions] - The permission config.
	 * @returns {Promise<{host: string[], byPath: string[], module: Array<string|boolean>, self: string[], members: Array<string|boolean>, twice: string[], called: string[]}>} What each read answered.
	 */
	async function read(isolation, nested, reloaded, permissions = undefined) {
		root = makeTestTmpDirSync("reload-held-open-run");
		mkdirSync(path.join(root, "ns"), { recursive: true });
		writeFileSync(path.join(root, "ns", "m.mjs"), SOURCE("1"));
		writeFileSync(path.join(root, "ns", "o.mjs"), "export const o = 1;\n");
		writeFileSync(path.join(root, "keeper.mjs"), KEEPER);
		api = await slothlet({ base: root, mode, runtime, silent: true, permissions });
		await api.ns.m.mem;
		const { mem, f } = api.ns.m;
		await api.keeper.take();
		const started = Promise.withResolvers();
		const gate = Promise.withResolvers();
		const body = async () => {
			started.resolve();
			await gate.promise;
			return {
				host: [mem.mark, await f()],
				byPath: [(await api.ns.m.mem).mark, await api.ns.m.f()],
				module: await api.keeper.read(),
				self: await api.keeper.path(),
				members: await api.keeper.members(),
				twice: isolation === "full" ? await api.keeper.twice() : [],
				called: isolation === "full" ? await api.keeper.called() : []
			};
		};
		const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation, fn });
		const run = nested ? scope(() => scope(body)) : scope(body);
		await started.promise;
		if (typeof reloaded === "function") reloaded();
		else {
			writeFileSync(path.join(root, "ns", "m.mjs"), SOURCE("2"));
			await api.slothlet.api.reload(reloaded);
		}
		await api.ns.m.mem;
		gate.resolve();
		return run;
	}

	for (const reloaded of ["ns", "ns.m"]) {
		for (const [name, isolation, nested] of [
			["full run", "full", false],
			["partial run", "partial", false],
			["run in a run", "full", true]
		]) {
			it(`${name}, reload(${reloaded}): the host's references answer the reload, reads by path the run's start`, async () => {
				const { host, byPath } = await read(isolation, nested, reloaded);
				expect(host).toEqual(["2", "2"]);
				expect(byPath).toEqual(["1", "1"]);
			});
		}
		for (const [name, nested] of [
			["full run", false],
			["run in a run", true]
		]) {
			it(`${name}, reload(${reloaded}): what a module kept answers the run's start, and so does \`self\`, read, called or constructed`, async () => {
				const { module, self, twice } = await read("full", nested, reloaded);
				expect(module).toEqual(["1", "1", "1", "1", true, "mark,only1"]);
				expect(self).toEqual(["1", "1", "1"]);
				expect(twice).toEqual(Array(9).fill("1"));
			});
			for (const policy of [undefined, "allow"]) {
				it(`${name}, reload(${reloaded}), permissions ${policy ? "on" : "off"}: a function's own members answer the run's start`, async () => {
					const { members, module, self, twice } = await read("full", nested, reloaded, policy && { mode: "on", policy });
					expect(members).toEqual(["1", "mark,only1", true, false]);
					expect(module).toEqual(["1", "1", "1", "1", true, "mark,only1"]);
					expect(self).toEqual(["1", "1", "1"]);
					expect(twice).toEqual(Array(9).fill("1"));
				});
			}
		}
	}

	for (const nested of [false, true]) {
		it(`${nested ? "run in a run" : "full run"}: a function the host changed and then replaced outside the run answers the run's start`, async () => {
			const { called } = await read("full", nested, () => {
				api.ns.m.f.mark = "3";
				api.ns.m.f = () => "3";
			});
			expect(called).toEqual(["1", "1", "1"]);
		});
	}
});

const PRIVATE_SOURCE = (mark) =>
	`export class P {\n\t#p = "${mark}";\n\to = "${mark}";\n\tread() {\n\t\treturn this.#p;\n\t}\n\tsetO(value) {\n\t\tthis.o = value;\n\t}\n}\nexport const inst = new P();\n`;
const PRIVATE_KEEPER = `import { self } from "@cldmv/slothlet/runtime";
let kept;
export async function take() {
	await self.ns.m.inst;
	kept = self.ns.m.inst;
}
export const setO = (value) => self.ns.m.inst.setO(value);
export const read = () => self.ns.m.inst.read();
export const readKept = () => kept.read();
`;
const CALLER_SOURCE = (mark) =>
	`import { self } from "@cldmv/slothlet/runtime";
export const open = { ok: "${mark}" };
export const inner = () => self.other.who();
export const later = async () => {
	await null;
	return self.other.who();
};
export const rd = () => self.other.data.v;
export const wr = () => {
	self.other.data.v = "hacked";
	return self.other.data.v;
};
export class K {
	constructor() {
		this.r = self.other.who();
	}
}
`;
const CALLER_KEEPER = `import { self } from "@cldmv/slothlet/runtime";
let kept;
export async function take() {
	await self.ns.m.open;
	kept = { inner: self.ns.m.inner, later: self.ns.m.later, rd: self.ns.m.rd, wr: self.ns.m.wr, K: self.ns.m.K };
}
const guarded = async (make) => {
	try {
		return await make();
	} catch (error) {
		return "!" + (error.code ?? error.constructor.name);
	}
};
export const viaKept = async () => [
	await guarded(() => kept.inner()),
	await guarded(() => kept.later()),
	await guarded(() => kept.rd()),
	await guarded(() => kept.wr()),
	await guarded(() => new kept.K().r)
];
export const viaPath = async () => [
	await guarded(() => self.ns.m.inner()),
	await guarded(() => self.ns.m.later()),
	await guarded(() => self.ns.m.rd()),
	await guarded(() => self.ns.m.wr()),
	await guarded(() => new self.ns.m.K().r)
];
`;
const KEYED_SOURCE = (mark) =>
	`export const secret = { k: "S${mark}", d: { e: "S${mark}" } };\nexport const slist = ["S${mark}", "x"];\nexport const open = { ok: "${mark}" };\n`;
const KEYED_KEEPER = `import { self } from "@cldmv/slothlet/runtime";
let secret, slist;
export async function take() {
	await self.ns.m.open;
	({ secret, slist } = self.ns.m);
}
export const keys = () => [Reflect.ownKeys(secret).join(), Reflect.ownKeys(slist).join()];
`;
const WHO_SOURCE = `export const who = () => "who";\nexport const data = { v: "d" };\n`;

/**
 * Write the fixture files, keep the references, open a full run, reload the folder outside it and load it on the
 * instance, then let the run's body make its call. The api and the scratch root land on the holder, so the
 * describe's afterEach shuts the instance down and removes the folder.
 * @param {{api: object|null, root: string|null}} holder - Where the instance and the scratch root are kept.
 * @param {object} setup - The rest.
 * @param {string} setup.mode - The loading mode.
 * @param {string} setup.runtime - The runtime.
 * @param {(mark: string) => string} setup.source - The owner module's source, written at version 1 and rewritten at version 2.
 * @param {Record<string, string>} setup.files - The other fixture files, keyed by path under the root.
 * @param {object} [setup.config] - More instance config (the permission rules among them).
 * @param {(api: object) => Promise<*>} [setup.before] - Made once, before the run opens.
 * @param {(api: object) => Promise<*>} [setup.act] - What the run makes once the reload has settled.
 * @returns {Promise<*>} What the run's body answered.
 */
async function heldAcrossReload(holder, { mode, runtime, source, files, config = {}, before = null, act = null }) {
	const root = makeTestTmpDirSync("reload-held-open-run");
	const put = (rel, text) => {
		mkdirSync(path.join(root, path.dirname(rel)), { recursive: true });
		writeFileSync(path.join(root, rel), text);
	};
	put("ns/m.mjs", source("1"));
	for (const [rel, text] of Object.entries(files)) put(rel, text);
	const api = await slothlet({ base: root, mode, runtime, silent: true, ...config });
	holder.api = api;
	holder.root = root;
	await api.ns.m.open;
	if (before) await before(api);
	const started = Promise.withResolvers();
	const gate = Promise.withResolvers();
	const run = api.slothlet.context.scope({
		context: {},
		isolation: "full",
		fn: async () => {
			started.resolve();
			await gate.promise;
			return act ? await act(api) : null;
		}
	});
	run.catch(() => {});
	await started.promise;
	put("ns/m.mjs", source("2"));
	await api.slothlet.api.reload("ns");
	await api.ns.m.open;
	gate.resolve();
	return run;
}

// The private faults live in lazy with the permission system off; eager, and lazy with it on, throw on next as the
// reloaded tree does, so those configs have no row here.
describe.each(["async", "live"].map((runtime) => ({ mode: "lazy", runtime })))(
	"a private-class instance an open run holds across a reload outside it > $runtime",
	({ mode, runtime }) => {
		const holder = { api: null, root: null };
		let api;

		afterEach(async () => {
			await holder.api?.slothlet.shutdown();
			if (holder.root) rmSync(holder.root, { recursive: true, force: true });
			holder.api = holder.root = null;
			api = null;
		});

		it("a method called by path after the reload writes to the instance the run held, not the reloaded one", async () => {
			await heldAcrossReload(holder, {
				mode,
				runtime,
				source: PRIVATE_SOURCE,
				files: { "ns/o.mjs": "export const o = 1;\n", "keeper.mjs": PRIVATE_KEEPER },
				act: (instance) => instance.keeper.setO("RUN")
			});
			api = holder.api;
			const live = await api.ns.m.inst;
			expect(live.o).toBe("2");
		});

		it("a method called by path and by a kept reference after the reload reads the instance the run held", async () => {
			const inRun = await heldAcrossReload(holder, {
				mode,
				runtime,
				source: PRIVATE_SOURCE,
				files: { "ns/o.mjs": "export const o = 1;\n", "keeper.mjs": PRIVATE_KEEPER },
				before: (instance) => instance.keeper.take(),
				act: async (instance) => [await instance.keeper.read(), await instance.keeper.readKept()]
			});
			expect(inRun).toEqual(["1", "1"]);
		});
	}
);

// What a function the run held calls, reads and writes on another module answers its maker; lazy refuses the
// reloaded tree already, so the row runs in eager alone.
describe.each(["async", "live"].map((runtime) => ({ mode: "eager", runtime })))(
	"what a function the run held calls after a reload outside it > $runtime",
	({ mode, runtime }) => {
		const holder = { api: null, root: null };

		afterEach(async () => {
			await holder.api?.slothlet.shutdown();
			if (holder.root) rmSync(holder.root, { recursive: true, force: true });
			holder.api = holder.root = null;
		});

		it("a call, a read and a write it makes on another module answer its maker, kept and by path", async () => {
			const inRun = await heldAcrossReload(holder, {
				mode,
				runtime,
				source: CALLER_SOURCE,
				files: { "ns/o.mjs": "export const o = 1;\n", "other.mjs": WHO_SOURCE, "keeper.mjs": CALLER_KEEPER },
				config: {
					permissions: { mode: "on", policy: "allow", rules: [{ caller: "keeper.**", target: "other.**", effect: "deny" }] }
				},
				before: (instance) => instance.keeper.take(),
				act: async (instance) => [await instance.keeper.viaKept(), await instance.keeper.viaPath()]
			});
			// The write the kept call made stays in the run's world: the read by path answers it afterwards.
			expect(inRun[0]).toEqual(["who", "who", "d", "hacked", "who"]);
			expect(inRun[1]).toEqual(["who", "who", "hacked", "hacked", "who"]);
		});
	}
);

describe.each(CONFIGS)("a denied reader's kept array in an open run after a reload outside it > $mode $runtime", ({ mode, runtime }) => {
	const holder = { api: null, root: null };

	afterEach(async () => {
		await holder.api?.slothlet.shutdown();
		if (holder.root) rmSync(holder.root, { recursive: true, force: true });
		holder.api = holder.root = null;
	});

	it("Reflect.ownKeys keeps the fixed length key beside the members it refuses", async () => {
		const inRun = await heldAcrossReload(holder, {
			mode,
			runtime,
			source: KEYED_SOURCE,
			files: { "ns/o.mjs": "export const o = 1;\n", "keeper.mjs": KEYED_KEEPER },
			config: {
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "keeper.**", target: "ns.m.secret", effect: "deny" },
						{ caller: "keeper.**", target: "ns.m.slist", effect: "deny" }
					]
				}
			},
			before: (instance) => instance.keeper.take(),
			act: (instance) => instance.keeper.keys()
		});
		expect(inRun).toEqual(["", "length"]);
	});
});
