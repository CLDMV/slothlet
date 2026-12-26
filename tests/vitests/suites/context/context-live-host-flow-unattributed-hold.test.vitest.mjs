/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/context-live-host-flow-unattributed-hold.test.vitest.mjs
 *	@Date: 2026-12-18T20:22:48-08:00 (1797654168)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T19:27:34-08:00 (1797823654)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A promise a build made under an unattributed run inside a host-started flow keeps the every-module
 * hold (#1480).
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

	// Eager live asks the hold too, but the hold leaves out the module the deferred call targets, so the deny on
	// px.** does not refuse it where lazy live does (#1726): that row fails against the issue until the hold covers
	// the target, with the refusal expected.
	(runtime === "live" && mode === "eager" ? it.fails : it)(
		"refuses the built module's deferred call under a deny on another module",
		async () => {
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
			await new Promise((resolve) => setImmediate(resolve));
			const outcome = await api.late.wait();
			if (runtime === "live" && mode === "lazy") {
				// Lazy live: the mark stopped at the unattributed run, so the reaction is work of every module of the
				// instance, and the deny on the module it calls refuses it.
				expect(outcome).toBe("PERMISSION_DENIED");
			} else if (runtime === "live") {
				// Eager live: the hold applies here as it does in lazy — docs/PERMISSIONS.md, "A flow no call waits for",
				// holds code of the instance that picks up after an await with no call waiting for it to every module of
				// the instance as well as to its definer. On this mode the hold is asked, but it leaves out the module the
				// call targets, so the deny on px.** does not refuse it (#1726): until the difference is fixed, the row
				// fails against the issue.
				expect(outcome).toBe("PERMISSION_DENIED");
			} else {
				// Async: there is no promise-hook path and no inherited mark to stop; the async runtime's own attribution
				// answers, and the call runs.
				expect(outcome).toBe("px");
			}
		}
	);
});
