/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-open-run.test.vitest.mjs
 *	@Date: 2026-12-27T23:56:00-08:00 (1798444560)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:58:22-08:00 (1798444702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
