/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-unattributed-registration.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an api call and a registration made on an unattributable resume answer (#633).
 *
 * @description
 * The registration sites capture the registering module's identity from the live caller and treat a
 * missing `currentWrapper` as "registered by the host" — hooks (`slothlet.hook.on`), the hook
 * handler's listener pin, event subscriptions (`slothlet.event.on`), delivery strategies
 * (`slothlet.event.strategy`). The missing wrapper has two different causes, and only one of them is
 * the host. The other is an identity the live runtime cannot attribute at all: two api paths of one
 * module suspended while the code registering runs in a file they both import (#512). A registration
 * made on that state must never be recorded as the host's — the guards refuse it, the way a call from
 * that code is refused.
 *
 * This suite pins the answers the runtime documents for that state today, which the guards must not
 * change:
 *
 - **Eager mode** — the calls of the resume are refused (the module's own leaf at the call gate,
   `resolveEnforcedCaller`'s unresolved verdict; the registration attempts by the captured route
   function's wrapper), so nothing registers at all: the registration attempts come back refused and
   no hook is on record.
 - **Lazy mode** — the calls run through references the module kept before the `await` (#661), so
   they are the module's, and the identity the registration sites capture is attributed to it: the
   hook is accepted and on record with a pinned handler, and the subscription's subscriber is the
   module — the same owner an attributed registration carries, never the host's empty one.
 *
 * In both modes nothing of the resume ever runs with the host's standing: the registered handler
 * reaches for a leaf no rule lets the module read, and it never answers with what only the host may
 * read. Registrations made while the identity IS attributed still succeed.
 *
 * Fixture (`api_tests/api_test_live_unattributed_registration`): `api/mod` is the module under test
 * with two api paths (`activate`, `peer`) that both import `lib/mod/resume.mjs`; `api/host/only`
 * holds a leaf no rule lets the module reach. Node live runtime only: the unattributable state is a
 * live-runtime behavior.
 *
 * @module tests/vitests/suites/permissions/permissions-unattributed-registration
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { hookOutcomes } from "../../../../api_tests/api_test_live_unattributed_registration/lib/mod/resume.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.resolve(__dirname, "../../../../api_tests/api_test_live_unattributed_registration/api");

const RULES = [
	// The module may reach its own leaves and the registration surfaces, so what the ambiguous resume
	// is refused for is its unattributable identity, not a missing rule.
	{ caller: "mod.**", target: "mod.**", effect: "allow" },
	{ caller: "mod.**", target: "slothlet.hook", effect: "allow" },
	{ caller: "mod.**", target: "slothlet.hook.**", effect: "allow" },
	{ caller: "mod.**", target: "slothlet.event", effect: "allow" },
	{ caller: "mod.**", target: "slothlet.event.**", effect: "allow" },
	// A registered hook fires only where a rule allows the typed fire target, so the fixture's hook
	// runs when the host calls the leaf it intercepts.
	{ caller: "mod.**", target: "mod.leaf.ping:before", effect: "allow" }
];

const PLATFORMS = getMatrixConfigs({ runtime: "live", hook: { enabled: true } });

/**
 * A promise and the function that releases it.
 * @returns {[Promise<void>, Function]} Gate and release.
 */
function gate() {
	let release;
	const promise = new Promise((resolve) => (release = resolve));
	return [promise, release];
}

/**
 * Let every pending microtask and one timer turn run.
 * @returns {Promise<void>} Resolves on the next macrotask.
 */
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Whether a registration result is a refusal: the attempt reported `PERMISSION_DENIED`, or the
 * subscription came back at the `deny` delivery level with nothing registered.
 * @param {*} result - What the registration attempt reported.
 * @returns {boolean} True when it is a refusal.
 */
function refused(result) {
	return result === "denied" || result?.level === "deny";
}

/**
 * The owner segment of a listener id (`<owner moduleID>:<event>:<n>`), empty for the host's.
 * @param {string} id - The listener id.
 * @returns {string} The owner moduleID.
 */
function ownerOf(id) {
	return String(id).split(":")[0];
}

describe.each(PLATFORMS)(
	"Permissions > a registration made while the registering identity cannot be attributed (#633) > $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			hookOutcomes.length = 0;
		});

		/**
		 * Boot the instance with the fixture and the module's rules.
		 * @returns {Promise<object>} The composed api.
		 */
		async function boot() {
			api = await slothlet({ ...config, base: BASE, silent: true, permissions: { policy: "deny", rules: RULES } });
			return api;
		}

		/**
		 * Drive the module's two api paths so both are suspended, then resume the first in the file they
		 * both import: the identity under which that code runs cannot be attributed.
		 * @returns {Promise<{proof: string, hook: *, event: *}>} The resume's results.
		 */
		async function unattributedResume() {
			const [activationGate, releaseActivation] = gate();
			const [waitGate, releaseWait] = gate();
			const activation = api.mod.activate("sibling", activationGate);
			await turn();
			const waiting = api.mod.peer.wait(waitGate);
			await turn();
			releaseActivation();
			const result = await activation;
			releaseWait();
			await waiting;
			return result;
		}

		it("answers a hook registration made on the ambiguous resume as documented, never as the host's", async () => {
			await boot();
			const result = await unattributedResume();
			if (config.mode === "lazy") {
				// The call runs through the reference the module kept, so it is the module's, and the
				// identity the registration captures is attributed to it: accepted, on record.
				expect(typeof result.hook).toBe("string");
			} else {
				// The calls of the resume are refused — the module's own leaf at the call gate, the
				// registration attempts by the captured route function's wrapper — because the identity
				// under which that code runs cannot be attributed. Nothing registers, and the
				// registration guards never fire here.
				expect(result.proof).toBe("denied");
				expect(result.hook).toBe("denied");
				expect(await api.slothlet.hook.remove({ pattern: "mod.leaf.ping" })).toBe(0);
			}
		});

		it("never hands a hook of the ambiguous resume the host's standing", async () => {
			await boot();
			const result = await unattributedResume();
			expect(await api.mod.leaf.ping()).toBe("pong");
			// The handler reaches a leaf no rule lets the module read, and records what the access
			// returned. It must never answer with what only the host may read. (A positive record — the
			// handler having fired held to the module — is not asserted: the hook this test's resume
			// registers does not fire on the host's later call, see the module-registered-hook issue.)
			expect(hookOutcomes).not.toContain("host-data");
			if (config.mode === "lazy") {
				// The hook is on record — accepted and attributed — so what holds the handler to the
				// module is its owner and its pin, and the fire-time check with them.
				expect(typeof result.hook).toBe("string");
				expect(await api.slothlet.hook.remove({ pattern: "mod.leaf.ping" })).toBe(1);
			} else {
				expect(result.hook).toBe("denied");
				expect(await api.slothlet.hook.remove({ pattern: "mod.leaf.ping" })).toBe(0);
				expect(hookOutcomes).toEqual([]);
			}
		});

		it("answers an event subscription made on the ambiguous resume as documented, never as the host's", async () => {
			await boot();
			const result = await unattributedResume();
			if (config.mode === "lazy") {
				// Attributed through the kept reference: the subscriber is the module. Only the host's
				// listener carries an empty owner, so a non-empty owner is the module's, never the host's.
				expect(result.event?.level).toBe("notify");
				expect(ownerOf(result.event.id)).not.toBe("");
			} else {
				expect(result.proof).toBe("denied");
				expect(refused(result.event)).toBe(true);
			}
		});

		it("still registers while the registering identity is attributed", async () => {
			await boot();
			const result = await api.mod.activate("control");
			// The same registrations, made while the module is who is running: both succeed.
			expect(typeof result.hook).toBe("string");
			expect(result.hook).not.toBe("denied");
			expect(result.event?.level).toBe("notify");
			// The registered handler is pinned to the module: were it not, its reach for the leaf no rule
			// lets the module read would answer with what only the host may read. The pin itself is
			// asserted by that effect — the lock marker and the stored handler are not reachable from a
			// test — and the record lands after the call answers, so a turn lets it land first.
			expect(await api.mod.leaf.ping()).toBe("pong");
			await turn();
			expect(hookOutcomes).not.toContain("host-data");
		});

		it('answers registrations unchanged under permissions mode "disabled"', async () => {
			// Nothing is checked under the mode (PERMISSIONS.md), so the guards step aside: the host's
			// registration and the module's attributed registration behave exactly as they do with the
			// system on.
			api = await slothlet({ ...config, base: BASE, silent: true, permissions: { mode: "disabled" } });
			const hostHook = await api.slothlet.hook.on("mod.leaf.ping:before", () => {});
			expect(typeof hostHook).toBe("string");
			const result = await api.mod.activate("control");
			expect(typeof result.hook).toBe("string");
			expect(result.hook).not.toBe("denied");
			// Nothing checks under the mode, so the subscription is answered "allow" — the mode's own
			// documented level, not the rules' "notify".
			expect(result.event?.level).toBe("allow");
		});
	}
);
