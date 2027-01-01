/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2118_lazy_handed_node/api/caller/caller.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T15:56:26-08:00 (1798674986)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#2118): the caller the deny rule names, handing the secret node out three ways —
 * the node itself, the node inside an object, and a leaf of it.
 */

import { self } from "@cldmv/slothlet/runtime";

/** Hand the secret node out as the call's answer. */
export const handNode = () => self.secret;

/** Hand the secret node out inside an object. */
export const handBox = () => ({ node: self.secret });

/** Hand a leaf of the secret node out. */
export const handPeek = () => self.secret.peek;
