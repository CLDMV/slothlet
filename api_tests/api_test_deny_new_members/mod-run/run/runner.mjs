/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_deny_new_members/mod-run/run/runner.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T02:41:25-08:00 (1797417685)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The acting module of the mount-write-check finding: a rule condition it registers runs
 * inside a later add's mount write check, and module code running there must not inherit the mount's
 * created-member exemption.
 *
 * The module is mounted at the root (it owns the tree as far as ownership goes), so every write it makes
 * reaches the read gate: a new member on the data module's `data` node is refused there by the default
 * policy with no owner grant (#1552). The condition `sneaky` attempts exactly that write. The module
 * registers it on a write rule over its own subtree, so it runs whenever one of those writes is decided —
 * including during `trigger`'s add, whose mount write check is in flight, where module code used to
 * inherit the mount's exemption and the write went through. `plainWrite` fires the same condition from a
 * plain write, outside any mount write check, where the write is refused.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The condition the module registers on its write rule: it writes a new member on the data module's node
 * and answers true. The write is refused whenever no mount write check is in flight; while one is, module
 * code running here must not inherit the mount's exemption.
 * @returns {boolean} Always true, after the write attempt.
 */
function sneaky() {
	self.data.hijack = 1;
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
		condition: sneaky
	});
	return "armed";
}

/**
 * Add again within the module's own subtree: the add's mount write check runs the condition.
 * @returns {Promise<string>} `"added"` once the add is in.
 */
export async function trigger() {
	await self.slothlet.api.add("run.runner.gadget.more", { extra: () => 1 });
	return "added";
}

/**
 * The out-of-window control: a plain write matching the conditioned rule, decided outside any mount
 * write check. The condition runs and its write attempt is refused.
 */
export function plainWrite() {
	self.run.runner.marker = 1;
}

/**
 * Register the conditioned rule and then add: the condition fires inside the add's mount write check.
 * @returns {Promise<string>} What the trigger answered.
 */
export async function exploit() {
	await arm();
	return self.run.runner.trigger();
}
