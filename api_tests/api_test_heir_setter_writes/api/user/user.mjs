/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_setter_writes/api/user/user.mjs
 *	@Date: 2026-12-11T23:19:02-08:00 (1797059942)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T23:19:02-08:00 (1797059942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that writes through objects inheriting from the nodes: the ones it kept before a run, or the ones
 * `self` answers when it runs.
 * @module api_test_heir_setter_writes.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";
import { deleteReadOnly, snap, write } from "../../lib/ops.mjs";

let kept = null;

const fresh = () => ({ a: self.data.a, c: self.data.c, prox: self.data.prox, other: self.data.other });

/** Keep the nodes. */
export function keep() {
	kept = fresh();
}

/**
 * Make one write.
 * @param {string} kind - A key of KINDS.
 * @param {boolean} useKept - Write through the nodes kept before, not through `self`.
 * @returns {Array<*>} What it answered.
 */
export function go(kind, useKept) {
	return write(kind, useKept ? kept : fresh());
}

/**
 * Define a read-only member, delete it and write it through an heir.
 * @param {boolean} useKept - Through the node kept before, not through `self`.
 * @returns {Array<*>} What it answered.
 */
export function removeReadOnly(useKept) {
	return deleteReadOnly((useKept ? kept : fresh()).a);
}

/**
 * What `self` and the nodes kept hold now.
 * @returns {{viaSelf: object, viaKept: object}} Each one's snapshot.
 */
export function held() {
	return { viaSelf: snap(fresh()), viaKept: snap(kept) };
}
