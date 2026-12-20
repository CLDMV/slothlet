/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/rl/rl.mjs
 *	@Date: 2026-12-20T01:30:53-08:00 (1797759053)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:31:19-08:00 (1797759079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the reload rows of the getter-answer-twin fixture reload: a getter and a data member whose
 * objects live in the shared record, so a fresh evaluation of the file answers the current ones.
 * @module api_tests/api_test_getter_answer_twin/rl/rl
 */

import { state } from "../lib/state.mjs";

/** The default export: the swinging getter and its data twin. */
const exp = {
	get swing() {
		return state.swing;
	},
	dswing: state.dswing,
	/**
	 * Put a new object in the data member `dswing`, as module code assigning its own export does.
	 * @returns {void}
	 */
	moveData() {
		exp.dswing = state.dswing = { s: "next" };
	}
};

export default exp;
