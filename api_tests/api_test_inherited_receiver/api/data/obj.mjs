/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_receiver/api/data/obj.mjs
 *	@Date: 2026-12-11T05:30:30+00:00 (1796967030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:29-08:00 (1798824989)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The data the receiver rows read (#1278): an object whose getter answers a member of its receiver,
 * as a plain object's does.
 * @module api_test_inherited_receiver.api.data.obj
 */

/**
 * An object with a data member, a getter that reads the receiver's member and a setter that writes it.
 */
const obj = {
	x: 7,
	get gx() {
		return this.x;
	},
	set sx(value) {
		this.x = value;
	}
};

export default obj;
