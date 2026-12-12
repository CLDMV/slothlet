/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/run-snapshot-refusal-after-restart.test.vitest.mjs
 *	@Date: 2026-12-05T19:49:52-08:00 (1796528992)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T20:00:35-08:00 (1796529635)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-snapshot-refusal-after-restart");
const BASE = path.join(ROOT, "api");
const STAMP = Symbol.for("slothlet.test.run-snapshot-refusal-after-restart.stamp");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [path.join(BASE, "calls"), path.join(BASE, "probe"), path.join(ROOT, "shared")]) mkdirSync(dir, { recursive: true });
	writeFileSync(
		path.join(ROOT, "shared", "stamp.mjs"),
		'export const stamp = globalThis[Symbol.for("slothlet.test.run-snapshot-refusal-after-restart.stamp")];\n'
	);
	writeFileSync(
		path.join(BASE, "calls", "calls.mjs"),
		'import { stamp } from "../../shared/stamp.mjs";\nexport function copyOf() {\n\treturn stamp;\n}\n'
	);
	writeFileSync(
		path.join(BASE, "probe", "probe.mjs"),
		'import { self, context } from "@cldmv/slothlet/runtime";\nimport { AsyncLocalStorage } from "node:async_hooks";\nexport function snap() {\n\tconst inside = AsyncLocalStorage.snapshot();\n\treturn () => inside(async () => ({ copy: await self.calls.copyOf(), who: context.who ?? null }));\n}\n'
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterEach(() => {
	delete globalThis[STAMP];
});

/**
 * Make the module snapshot in a run, restart the instance with a new stamp, then call the snapshot outside any run.
 * @param {{mode: string, permissions: object|undefined}} options - The mode and the `permissions` config.
 * @returns {Promise<{copy: *, who: string|null}>} What the snapshot answered, or the error code it threw as `copy`.
 */
async function scenario({ mode, permissions }) {
	globalThis[STAMP] = 1;
	const api = await slothlet({
		base: BASE,
		runtime: "live",
		mode,
		silent: true,
		context: { who: "instance" },
		...(permissions ? { permissions } : {})
	});
	try {
		let handed = null;
		await api.slothlet.context.run({ who: "run" }, async () => {
			handed = await api.probe.snap();
		});
		for (let index = 0; index < 4; index++) await new Promise((resolve) => setImmediate(resolve));
		globalThis[STAMP] = 2;
		await api.slothlet.restart();
		for (let index = 0; index < 4; index++) await new Promise((resolve) => setImmediate(resolve));
		try {
			return await handed();
		} catch (error) {
			return { copy: error?.code ?? String(error), who: null };
		}
	} finally {
		await api.slothlet.shutdown();
	}
}

describe("live runtime: a module snapshot made in a run, called after a restart", () => {
	it("lazy mode, permissions on: the replaced module's self call is refused", async () => {
		const answer = await scenario({ mode: "lazy", permissions: { mode: "on", rules: [] } });
		expect(answer).toEqual({ copy: "PERMISSION_DENIED", who: null });
	});

	it("eager mode, permissions on: the replaced module's self call is refused", async () => {
		const answer = await scenario({ mode: "eager", permissions: { mode: "on", rules: [] } });
		expect(answer).toEqual({ copy: "PERMISSION_DENIED", who: null });
	});

	it("lazy mode, permissions off: the snapshot reads the run's context and the rebuilt tree", async () => {
		const answer = await scenario({ mode: "lazy", permissions: undefined });
		expect(answer).toEqual({ copy: 2, who: "run" });
	});
});
