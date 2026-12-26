/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_deny_new_members/mod-run/run/runner.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:35:56-08:00 (1797716156)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose rule condition writes a new member on another module's node. The condition runs
 * whenever a write the rule covers is decided, the checks of a later `api.add` of the module's included, and its own
 * write is held to the rules as any write by module code is (#1552).
 *
 * The module is mounted at the root, so every write it makes reaches the read gate: a new member on the data module's
 * `data` node is refused there by the default policy (#1552). The condition `writeOther` makes that write. The module
 * registers it on a write rule over its own subtree, so it runs while `addMore`'s add is checked, and again for
 * `plainWrite`'s plain write; the condition's write is refused both times.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The condition the module registers on its write rule: it writes a new member on the data module's node and
 * answers true.
 * @returns {boolean} Always true, after the write attempt.
 */
function writeOther() {
	self.data.fromCondition = 1;
	return true;
}

/**
 * Register the conditioned write rule over the module's own subtree.
 * @returns {Promise<string>} `"armed"`.
 */
export async function arm() {
	self.slothlet.permissions.rules.add({
		caller: "run.runner.**",
		target: "run.**:write",
		effect: "allow",
		condition: writeOther
	});
	return "armed";
}

/**
 * Add within the module's own subtree: the add's checks run the condition.
 * @returns {Promise<string>} `"added"` once the add is in.
 */
export async function addMore() {
	await self.slothlet.api.add("run.runner.gadget.more", { extra: () => 1 });
	return "added";
}

/**
 * A plain write matching the conditioned rule. The condition runs and its write is refused.
 */
export function plainWrite() {
	self.run.runner.marker = 1;
}

/**
 * Register the conditioned rule and then add: the condition runs while the add is checked.
 * @returns {Promise<string>} What `addMore` answered.
 */
export async function armThenAdd() {
	await arm();
	return self.run.runner.addMore();
}
