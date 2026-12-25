/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/fronting-ownership.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T00:00:00-08:00 (1798185600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The live fronting registrations of an ownership node, and the contributor they answer.
 * @module @cldmv/slothlet/helpers/fronting-ownership
 * @internal
 *
 * @description
 * One read, one answer: which module a node fronting a module's own Proxy answers for, wherever the ownership
 * walks ask it — the write gate's host-owned climb, the ownership refusal's own walk, the read gate's owner grant
 * and the member-creation gate (#1627, #2195). A registration whose definer is a module answers over the base's
 * own, determinately — the module-over-base answer does not depend on the order the node's registrations landed
 * in; with two module definers the newest answers, whose Proxy is the live value.
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";
import { listPush, String } from "#helpers/intrinsics";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * The live fronting registrations in an ownership stack, newest last: entries that front a module's own Proxy, that
 * no replace took off the api, and no shadowing holds down. An entry a merge flagged a loss or a replace shadowed
 * holds a Proxy that is not live at the path, so it governs nothing, as the current entry read skips it.
 * @param {ReadonlyArray<object>} history - The node's ownership entries, oldest first.
 * @returns {ReadonlyArray<object>} The live fronting entries, newest last.
 * @internal
 */
export function liveFrontingEntries(history) {
	const fronting = [];
	for (let index = 0; index < history.length; index++) {
		const entry = history[index];
		if (entry?.frontsUserProxy === true && !entry.isMergeLoss && !entry.shadowedBy) listPush(fronting, entry);
	}
	return fronting;
}

/**
 * The module the live fronting registrations of a node answer for: a registration whose definer is a module over
 * the base's own, newest first, determinately — where every live fronting registration's definer is the base's,
 * the base answers; where none fronts one, null.
 * @param {ReadonlyArray<object>} fronting - The live fronting entries, newest last (see {@link liveFrontingEntries}).
 * @param {string} baseModuleID - The base module's id.
 * @returns {string|null} The contributor's moduleID, or null.
 * @internal
 */
export function frontingContributor(fronting, baseModuleID) {
	for (let index = fronting.length - 1; index >= 0; index--) {
		const moduleID = String(fronting[index].moduleID);
		if (moduleID !== baseModuleID) return moduleID;
	}
	return fronting.length > 0 ? String(fronting[fronting.length - 1].moduleID) : null;
}
