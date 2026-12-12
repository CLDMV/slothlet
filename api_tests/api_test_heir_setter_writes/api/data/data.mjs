/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_setter_writes/api/data/data.mjs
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
 * @fileoverview The objects the rows write through: setters, a class's setters and a Proxy, whose code writes to another
 * object this module keeps a node of.
 * @module api_test_heir_setter_writes.api.data.data
 */

import { self } from "@cldmv/slothlet/runtime";
import { make } from "../../lib/ops.mjs";

let kept = null;

const made = make(() => kept);

export const a = made.a;
export const c = made.c;
export const prox = made.prox;
export const other = made.other;

/** Keep the node `self.data.other` answers now, the one the setters and the trap write to. */
export function keep() {
	kept = self.data.other;
}
