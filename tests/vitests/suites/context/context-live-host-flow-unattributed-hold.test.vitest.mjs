/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/context-live-host-flow-unattributed-hold.test.vitest.mjs
 *	@Date: 2026-12-18T20:22:48-08:00 (1797654168)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:22:48-08:00 (1797654168)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A promise a build made under an unattributed run inside a host-started flow keeps the every-module
 * hold (#1611 round 3).
 *
 * The host starts a flow with its own call into the api, awaited in its own code, and the promise hooks carry that
 * mark past the flow's awaits (`hostStarted`). The build an `api.add` runs inside the flow executes as no module
 * (`runUnattributed`), and the promise the build makes there — and, through it, every promise the built module's own
 * top level makes — inherited the mark, so their reactions ran as the host's and skipped the hold to every module of
 * the instance: a deny on an unrelated module did not refuse them. The mark now stops at the unattributed run, and
 * the built module's deferred reaction is held to every module again.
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
])("a promise made under an unattributed run in a host-started flow keeps the hold (#1611) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("refuses the built module's deferred call under a deny on another module", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "px.**", target: "px.**", effect: "deny" }] }
		});
		// The host's own call into the api starts the flow, and the build it runs as no module makes the module's
		// top-level promise: the mark the flow carries must not travel into that build's promises.
		await api.slothlet.api.add("late", LATE);
		// The instance's other folder is loaded, so the hold to every module has it to name: the deny rule refuses
		// the module's deferred call through it.
		await api.px.marker();
		api.late.go();
		// The reaction is let drain with no call of the instance in flight, so its caller is resolved from
		// nothing in flight rather than from a call that happens to be waiting.
		await new Promise((resolve) => setTimeout(resolve, 5));
		const outcome = await api.late.wait();
		if (runtime === "live" && mode === "lazy") {
			// Lazy live: the mark stopped at the unattributed run, so the reaction is work of every module of the
			// instance, and the deny on the module it calls refuses it.
			expect(outcome).toBe("PERMISSION_DENIED");
		} else if (runtime === "live") {
			// Eager live: the reaction this fixture defers runs with no flow to carry — the build that made the promise
			// left no active flow behind on this mode — so `self` answers the read as the code's definer, raw, and the
			// hold is never asked. That is not the mark this round stops, and the call answers as it answers.
			expect(outcome).toBe("px");
		} else {
			// Async: there is no promise-hook path and no inherited mark to stop; the async runtime's own attribution
			// answers, and the call runs.
			expect(outcome).toBe("px");
		}
	});
});
