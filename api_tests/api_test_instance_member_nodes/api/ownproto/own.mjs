/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/ownproto/own.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:35:16-08:00 (1797143716)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The own-prototype layout: an object with a prototype of its own as the default.
 * @module api_test_instance_member_nodes.api.ownproto.own
 */
import { makePlain } from "../../lib/instance.mjs";

const base = {
	base() {
		return "base";
	}
};

export default Object.setPrototypeOf(makePlain(), base);
