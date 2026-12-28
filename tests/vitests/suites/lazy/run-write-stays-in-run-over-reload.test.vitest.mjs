/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/run-write-stays-in-run-over-reload.test.vitest.mjs
 *	@Date: 2026-12-28T05:33:22-08:00 (1798464802)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:33:22-08:00 (1798464802)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a module writes in an open full run stays in the run when the file was reloaded outside it (#1446).
 *
 * @description
 * A write of an ordinary member of an instance with private fields, made by a module in a full run after the folder was
 * reloaded outside it, does not reach the instance the reload made: a full run does not change the instance.
 *
 * @module tests/vitests/suites/lazy/run-write-stays-in-run-over-reload
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const SOURCE = (mark) =>
	`class P { #p = "${mark}"; o = "${mark}"; setP(x) { this.#p = x; } setO(x) { this.o = x; } readP() { return this.#p; } }\nexport const inst = new P();\nclass Q { o = "${mark}"; setO(x) { this.o = x; } }\nexport const open = new Q();\nexport const outside = () => [inst.readP(), inst.o, open.o].join();\n`;
const KEEPER = `import { self } from "@cldmv/slothlet/runtime";
let kept;
export async function take() {
	await self.ns.m.inst;
	kept = { inst: self.ns.m.inst, open: self.ns.m.open };
}
export const ask = (via) => {
	const m = via === "kept" ? kept : self.ns.m;
	const out = [];
	for (const step of [() => (m.inst.setP("run"), m.inst.readP()), () => (m.inst.setO("run"), m.inst.o), () => (m.open.setO("run"), m.open.o), () => ((m.inst.o = "write"), m.inst.o)]) {
		try {
			out.push(step());
		} catch (error) {
			out.push("threw " + error.constructor.name);
		}
	}
	return out;
};
`;
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a member written in an open full run, the folder reloaded outside it > $mode $runtime", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		if (root) rmSync(root, { recursive: true, force: true });
		api = root = null;
	});

	for (const via of ["self", "kept"]) {
		// Eager, written through `self`: left out, a fault of its own.
		if (mode === "eager" && via === "self") continue;

		it(`does not reach the reloaded instance, written through ${via}`, async () => {
			root = makeTestTmpDirSync("run-write-over-reload");
			mkdirSync(path.join(root, "ns"), { recursive: true });
			writeFileSync(path.join(root, "ns", "m.mjs"), SOURCE("1"));
			writeFileSync(path.join(root, "ns", "z.mjs"), "export const z = 1;\n");
			writeFileSync(path.join(root, "keeper.mjs"), KEEPER);
			api = await slothlet({ base: root, mode, runtime, silent: true });
			await api.ns.m.inst;
			await api.keeper.take();
			const started = Promise.withResolvers();
			const gate = Promise.withResolvers();
			const run = api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					started.resolve();
					await gate.promise;
					return api.keeper.ask(via);
				}
			});
			await started.promise;
			writeFileSync(path.join(root, "ns", "m.mjs"), SOURCE("2"));
			await api.slothlet.api.reload("ns");
			await api.ns.m.inst;
			gate.resolve();
			await run;
			expect(api.ns.m.outside()).toBe("2,2,2");
		});
	}
});
