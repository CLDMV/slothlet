/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-inflight-default-object.test.vitest.mjs
 *	@Date: 2026-11-30T21:30:43-08:00 (1796103043)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:36:07-08:00 (1796106967)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A first call to a lazy leaf exported as an object with a default function runs as a call of that leaf
 * (#1118).
 *
 * @description
 * In lazy mode a call that arrives while the leaf's file is still loading waits for it, then runs the leaf. For a file
 * exporting an object whose `default` is a function, that call has to run inside the context like every other call: the
 * leaf knows who called it, and reads the context of the `run()` it was called in, on the first call as on later ones.
 * @module tests/vitests/suites/lazy/lazy-inflight-default-object
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_handled_promise_cases/api");

describe.each(["async", "live"])("a lazy first call to an object's default function > %s runtime", (runtime) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	it("knows the file that called it before the file has loaded, as once it has", async () => {
		api = await slothlet({ mode: "lazy", runtime, base: BASE, silent: true });
		const first = await api.chain.callsBoxed("caller");
		const second = await api.chain.callsBoxed("caller");
		expect(second).toBe("chain.callsBoxed");
		expect(first).toBe(second);
	});

	it("runs as its own leaf before the file has loaded", async () => {
		api = await slothlet({ mode: "lazy", runtime, base: BASE, silent: true });
		expect(await api.boxed("self")).toBe("boxed");
	});

	it("reads the run's context before the file has loaded", async () => {
		api = await slothlet({ mode: "lazy", runtime, base: BASE, silent: true });
		const seen = await api.slothlet.context.run({ user: "a" }, () => api.boxed());
		expect(seen).toMatchObject({ user: "a" });
	});
});
