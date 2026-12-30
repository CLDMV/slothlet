/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/context-live-eager-hold-names-target-module.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T14:01:38-08:00 (1798668098)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The every-module hold on the live runtime names the module a deferred call targets (#1726).
 *
 * Code of the instance that picks up after an `await` with no call waiting for it is held to every module of the
 * instance as well as to its definer (docs/PERMISSIONS.md, "A flow no call waits for"): where any module would be
 * refused the access, it is refused. A module's own node stands for it in the hold, and the rules that name it
 * decide its co-sign — the self-call bypass answers for code of a file calling its own, and the node is not that.
 * On eager mode the node of a folder composed by its self-named file carries the file as its source path, which
 * took the bypass and left the module the call targets out of the hold; the hold refused on lazy mode only.

 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = new URL("../../../../api_tests/api_test_1611_host_hold_unattributed/api", import.meta.url).pathname;
const LATE = new URL("../../../../api_tests/api_test_1611_host_hold_unattributed/late", import.meta.url).pathname;

describe.each([
	{ mode: "lazy", runtime: "live" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "async" }
])("the hold names the module a deferred call targets (#1726) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	// A deferred call the built module's top level made, held to every module of the instance: the module it calls
	// would be refused by a rule naming it, so the call is refused, on lazy and on eager alike.
	it("refuses the deferred call under a deny on the module it calls", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "px.**", target: "px.**", effect: "deny" }] }
		});
		await api.slothlet.api.add("late", LATE);
		await api.px.marker();
		api.late.go();
		await new Promise((resolve) => setImmediate(resolve));
		const outcome = await api.late.wait();
		if (runtime === "live") {
			// The hold is asked on both modes: the module the call targets is among the modules it is held to, and
			// the deny on px.** refuses it.
			expect(outcome).toBe("PERMISSION_DENIED");
		} else {
			// Async: there is no promise-hook path and no inherited mark to stop; the async runtime's own attribution
			// answers, and the call runs.
			expect(outcome).toBe("px");
		}
	});

	// With nothing denied the deferred call runs as before, on both modes.
	it("runs the deferred call with no deny", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		await api.slothlet.api.add("late", LATE);
		await api.px.marker();
		api.late.go();
		await new Promise((resolve) => setImmediate(resolve));
		expect(await api.late.wait()).toBe("px");
	});

	// A deny on the module that defers refuses the call as the definer's, on both runtimes.
	it("refuses the deferred call under a deny on the module that defers", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "late.**", target: "px.**", effect: "deny" }] }
		});
		await api.slothlet.api.add("late", LATE);
		await api.px.marker();
		api.late.go();
		await new Promise((resolve) => setImmediate(resolve));
		expect(await api.late.wait()).toBe("PERMISSION_DENIED");
	});
});
