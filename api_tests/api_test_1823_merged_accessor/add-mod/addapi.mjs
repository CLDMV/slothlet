/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_accessor/add-mod/addapi.mjs
 *	@Date: 2026-12-23T03:51:57-08:00 (1798026717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T03:51:57-08:00 (1798026717)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `addapi` file added onto `pane` through `api.slothlet.api.add()`: its default object holds the accessors the
 * add merges onto the node, and the functions a run calls into the file with.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeMerged } from "../lib/merged.mjs";

const { obj, state, takeDown } = makeMerged();

/**
 * The call into the file that deletes and replaces the accessors.
 * @returns {void}
 */
obj.setup = () => takeDown();

/**
 * What the module's state holds now.
 * @returns {object} The state.
 */
obj.raw = () => ({ ...state });

/**
 * A module write through its own `self` to a member of the node.
 * @param {string|symbol} key - The member.
 * @param {number} value - The value.
 * @returns {void}
 */
obj.writeByModule = (key, value) => {
	self.pane[key] = value;
};

export default obj;
