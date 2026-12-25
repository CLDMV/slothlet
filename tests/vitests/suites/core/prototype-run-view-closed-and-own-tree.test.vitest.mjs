/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-run-view-closed-and-own-tree.test.vitest.mjs
 *	@Date: 2026-12-25T09:39:53-08:00 (1798220393)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T09:41:14-08:00 (1798220474)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function root's `prototype` keeps its value when a run's `self` that described it is closed, and is
 * described with the value a read answers once the run has a tree of its own (docs/CONTEXT-PROPAGATION.md, "Full
 * Isolation (Default)"): as on the plain function.
 * @module tests/vitests/suites/core/prototype-run-view-closed-and-own-tree
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-run-view-closed-and-own-tree");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const describeIt = (holder) => Object.getOwnPropertyDescriptor(holder, "prototype");
const start = async ({ mode, runtime }) => {
	const api = await slothlet({ base: path.join(ROOT, runtime), mode, runtime, silent: true });
	api.prototype.seed = "start";
	return api;
};

beforeAll(() => {
	mkdirSync(path.join(ROOT, "extra"), { recursive: true });
	writeFileSync(path.join(ROOT, "extra", "one.mjs"), `export const one = () => 1;\n`);
	for (const runtime of ["async", "live"]) {
		mkdirSync(path.join(ROOT, runtime), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\n`);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe.each(CONFIGS)("$mode $runtime", (config) => {
	describe.each(["preventExtensions", "seal", "freeze"])("Object.%s of the run's self", (how) => {
		it("keeps the prototype the run defined after it was described", async () => {
			const api = await start(config);
			try {
				const { run } = api.slothlet.context;
				const seen = await run.self({}, (view) => {
					describeIt(view);
					Reflect.defineProperty(view, "prototype", { value: { seed: "run" } });
					Object[how](view);
					return [view.prototype?.seed, describeIt(view).value?.seed];
				});
				expect(seen).toEqual(["run", "run"]);
				expect(api.prototype.seed).toBe("start");
			} finally {
				await api.shutdown();
			}
		});
		it("keeps the prototype in a nested run after the host made it read-only", async () => {
			const api = await start(config);
			try {
				const { run } = api.slothlet.context;
				const seen = await run.self({}, () =>
					run.self({}, (view) => {
						describeIt(view);
						Reflect.defineProperty(api, "prototype", { writable: false });
						Object[how](view);
						return view.prototype?.seed;
					})
				);
				expect(seen).toBe("start");
			} finally {
				await api.shutdown();
			}
		});
	});
	it("a nested run with a tree of its own describes the prototype it reads", async () => {
		const api = await start(config);
		try {
			const { run } = api.slothlet.context;
			const seen = await run.self({}, () =>
				run.self({}, async (view) => {
					await api.slothlet.api.add("extra", path.join(ROOT, "extra"));
					const { value } = describeIt(view);
					value.written = 1;
					return [value === view.prototype, view.prototype.written];
				})
			);
			expect(seen).toEqual([true, 1]);
			expect(api.prototype.written).toBeUndefined();
		} finally {
			await api.shutdown();
		}
	});
});
