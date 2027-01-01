/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/writer/writer.mjs
 *	@Date: 2026-12-26T22:01:17-08:00 (1798351277)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:41-08:00 (1798824821)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that calls the denied method of the instance `twin` exports, in the shapes #1738 names:
 * a plain dotted call, one made after the node is stored under a key, and one made inside `run.self`'s view.
 * @module api_tests/api_test_1738_2380_lazy_deny/writer/writer
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Calls the denied method of the instance `twin` exports, as the issue writes it: a plain sync arrow.
 * @returns {Twin} The instance the method answers, or throws the refusal.
 */
export const sync = () => self.twin.a.who();

/**
 * Stores the instance's node under a key first, then calls its denied method through the key.
 * @returns {Twin} The instance the method answers, or throws the refusal.
 */
export const stored = () => {
	const held = self.twin.a;
	return held.who();
};

/**
 * Calls the denied method of the instance `twin` exports inside the module's own `run.self` view.
 * @returns {Promise<Twin>} The instance the method answers, or rejects with the refusal.
 */
export const runSelf = () => self.slothlet.context.run.self({}, (view) => view.twin.a.who());
