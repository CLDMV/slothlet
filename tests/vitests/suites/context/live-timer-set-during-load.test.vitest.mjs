/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-timer-set-during-load.test.vitest.mjs
 *	@Date: 2026-12-30T17:09:55-08:00 (1798679395)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:25:04-08:00 (1798680304)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A timer a file sets again while the instance is still building belongs to the file that set it, not
 * to whichever file is loading when the timer is registered.
 *
 * @description
 * Fixture `api_test_2458_timer_during_load`. `timer.mjs` sets a timer at its top level; it fires 1 ms later, while
 * `zslow.mjs` is still loading (a 500 ms top-level await), and sets a second timer. What the host queues is applied
 * by that second timer, and the module's own reads run in its callback. The rule denies `timer.**` the call of
 * `deep.hidden`, with `caller.capture: false`, so the caller is told from the run.
 *
 * The bug (#2458): the second timer is registered by code running as no one — the load-pinned callback of `timer`'s
 * load, whose record has not resolved yet — and the registration is then attributed to the only pending load,
 * `zslow`'s, without checking that the running code is its own. The queued call a rule refuses runs, and a read of
 * the module's own deep member answers as another module's read. A timer set at the top level — whose registration
 * is recorded for the file — is the control, and so are `capture: true` and the async runtime, where the flow
 * carries the file.
 *
 * The rows that wait for the timers settle on the fixture's own promises and markers; the delays are the recipe's
 * (the outer timer at 1 ms, the second at 900 ms, the await at 500 ms), and the bounded poll is the gate on what
 * the queued call answered.
 *
 * @module tests/vitests/suites/context/live-timer-set-during-load
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2458_timer_during_load/api");

/** What the rule refuses: the code the queued call was refused with. */
const DENIED = "PERMISSION_DENIED";
/** What the module's own direct call answers with when it is refused (the constructor name). */
const REFUSED = "SlothletError";

/**
 * Compose the fixture and boot it with the recipe's rules.
 * @param {object} options - The instance's options.
 * @param {string} options.runtime - The runtime.
 * @param {boolean} [options.capture=false] - Whether the caller is captured at the read.
 * @returns {Promise<object>} The api.
 */
const boot = async ({ runtime, capture = false }) => {
	globalThis.__I2458_HIDDEN_RAN = false;
	globalThis.__I2458_QUEUE_ERR = undefined;
	const api = await slothlet({
		base: FIXTURE,
		mode: "eager",
		runtime,
		silent: true,
		permissions: {
			mode: "on",
			policy: "allow",
			caller: { capture },
			rules: [{ caller: "timer.**", target: "deep.hidden", effect: "deny" }]
		}
	});
	return api;
};

describe.each([
	{ runtime: "live", capture: false },
	{ runtime: "live", capture: true },
	{ runtime: "async", capture: false }
])("a timer set again while the instance is still building > $runtime > capture:$capture", ({ runtime, capture }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("the queued call a rule refuses does not run", async () => {
		api = await boot({ runtime, capture });
		const uncaught = [];
		const onUncaught = (error) => uncaught.push(String(error?.code ?? error));
		process.on("uncaughtException", onUncaught);
		try {
			expect(await api.timer.fill()).toBe("pushed");
			// Outlive the second timer: the poll ends when the queued call has run or been refused.
			await new Promise((resolve) => {
				const started = Date.now();
				const step = () => {
					if (globalThis.__I2458_HIDDEN_RAN || uncaught.length > 0) return resolve(true);
					if (Date.now() - started > 4000) return resolve(false);
					setTimeout(step, 25);
				};
				step();
			});
		} finally {
			process.off("uncaughtException", onUncaught);
		}
		expect(uncaught).toEqual([DENIED]);
		expect(globalThis.__I2458_HIDDEN_RAN).toBe(false);
	});

	it("the module's own direct call is refused", async () => {
		api = await boot({ runtime, capture });
		expect(await api.timer.direct()).toBe(REFUSED);
	});

	it("a read of its own deep member through the set-again timer answers as the module's own", async () => {
		api = await boot({ runtime, capture });
		expect(await api.timer.deepCheck(300)).toBe("equal:true");
	});

	it("the same read through a timer set at the top level answers as its own", async () => {
		api = await boot({ runtime, capture });
		expect(await api.timer.topCheck(300)).toBe("equal:true");
	});
});
