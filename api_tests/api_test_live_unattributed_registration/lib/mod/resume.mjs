/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_unattributed_registration/lib/mod/resume.mjs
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
 * @fileoverview The sibling file of the module where an activation resumes after its `await` —
 * imported by both of the module's api paths, so while the module's second call is suspended the
 * stack cannot tell which of them is running here (#512). The registrations under test are made
 * from this file through references captured before the `await` (#661), so the calls themselves
 * are the module's while the registering identity the registration captures cannot be attributed.
 * @module api_test_live_unattributed_registration.mod.resume
 */
import { self } from "@cldmv/slothlet/runtime";
import { attempt } from "../attempt.mjs";

/**
 * What the hook handler records when the host fires it. Cleared by the suite between tests.
 * @type {Array<*>}
 */
export const hookOutcomes = [];

/**
 * The hook handler registered on the ambiguous resume: it reaches for a leaf no rule lets the
 * module read, and records what the access returned. The record awaits the access, so the settled
 * outcome is what lands — in lazy mode the call materializes on demand and answers asynchronously.
 */
async function hookHandler() {
	hookOutcomes.push(await attempt(() => self.host.only.data()));
}

/**
 * The event listener registered on the ambiguous resume. It records nothing; the test under
 * assertion is whether the subscription is accepted at all.
 */
function eventListener() {}

/**
 * Wait on the gate, then make the registrations from this sibling file.
 *
 * The references to the registration surfaces are taken before the `await`, while the flow is
 * attributed, so the calls below run through nodes the module kept (#661): the calls are the
 * module's, but the identity the registration sites capture is read fresh at this moment, when two
 * api paths of the module are suspended and the shared file cannot say which of them runs.
 * @param {Promise<void>} gate - Released by the test.
 * @returns {Promise<{proof: string, hook: *, event: *}>} `proof` — a direct call of the module's
 *   own leaf, refused while the identity is unresolved; `hook` — the hook registration's result;
 *   `event` — the event subscription's result.
 */
export async function afterGate(gate) {
	const hookOn = self.slothlet.hook.on;
	const eventOn = self.slothlet.event.on;
	await gate;
	const proof = attempt(() => self.mod.leaf.ping());
	const hook = attempt(() => hookOn("mod.leaf.ping:before", hookHandler));
	const event = attempt(() => eventOn("mod.event", eventListener));
	return { proof, hook, event };
}

/**
 * The same registrations made while the registering identity IS attributed — the control that the
 * fixture's rules let the module register, so a refusal of the unattributable ones is identity
 * driven, not a blanket denial.
 * @returns {Promise<{hook: *, event: *}>} The hook registration's and the subscription's results.
 */
export async function attributedRegistrations() {
	const hook = attempt(() => self.slothlet.hook.on("mod.leaf.ping:before", hookHandler));
	const event = attempt(() => self.slothlet.event.on("mod.event", eventListener));
	return { hook, event };
}
