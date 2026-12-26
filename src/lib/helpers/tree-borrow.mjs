/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/tree-borrow.mjs
 *	@Date: 2026-12-09T09:18:44-08:00 (1796836724)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:16-08:00 (1797784756)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The internal switch and hooks of a run's borrowed top-level keys (#936, stage 1a).
 * @module @cldmv/slothlet/helpers/tree-borrow
 * @internal
 *
 * @description
 * A run that changes its tree is meant to borrow the top-level keys it did not touch from the tree it started on
 * instead of rebuilding them. This module holds the one internal switch for that work and the hooks the run layer
 * installs, so the node traps and the root can ask the run layer without importing it. The switch is private and not
 * documented. It defaults off, and while it is off nothing here changes what slothlet does: no set holds a borrowed
 * key, so every check behind the hooks is skipped. Only the stage's tests turn it on, through {@link setTreeBorrow}.
 */

import { SlothletError } from "#errors";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * The state: the switch and the hooks `unified-wrapper/run` installs when it loads.
 * @type {{on: boolean, answers: (Function|null), start: (Function|null), startHost: (Function|null), borrowedByReader: (Function|null), barrier: (Function|null), borrow: (Function|null), outside: (Function|null), keepingPass: (Function|null), mirrorAround: (Function|null)}}
 * @private
 */
export const treeBorrow = {
	on: false,
	answers: null,
	start: null,
	startHost: null,
	borrowedByReader: null,
	barrier: null,
	borrow: null,
	outside: null,
	keepingPass: null,
	mirrorAround: null
};

/**
 * Turn the internal switch on or off. Test seam: nothing in slothlet turns it on.
 * @param {boolean} on - The new value.
 * @returns {boolean} The previous value.
 * @internal
 *
 * @example
 * const before = setTreeBorrow(true);
 * try { await run(); } finally { setTreeBorrow(before); }
 */
export function setTreeBorrow(on) {
	const before = treeBorrow.on;
	treeBorrow.on = on === true;
	return before;
}

/**
 * Make a run's tree hold the tree it started on's own nodes at the given top-level keys, as a borrowing copy will.
 * Test seam for stage 1a: nothing in slothlet borrows by itself yet. The run must already have a tree of its own, and
 * the switch must be on.
 * @param {object} view - The run's `self` view (what `context.run.self` hands to its callback).
 * @param {string[]} keys - The top-level keys to borrow.
 * @returns {{borrowed: Array<[string, number]>}} The keys borrowed with the epoch of the node held at each.
 * @throws {SlothletError} INTERNAL_TREE_BORROW_OFF when the switch is off; INTERNAL_RUN_TREE_NOT_OWN when the run has no
 *   tree of its own; INVALID_ARGUMENT when a key holds no api node.
 * @internal
 *
 * @example
 * await api.slothlet.context.run.self({}, async (view) => {
 *   await api.slothlet.api.add("extra", dir);
 *   borrowKeys(view, ["data"]);
 * });
 */
export function borrowKeys(view, keys) {
	if (!treeBorrow.on) throw new SlothletError("INTERNAL_TREE_BORROW_OFF");
	return treeBorrow.borrow(view, keys);
}
