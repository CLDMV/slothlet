/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api/y.cjs
 *	@Date: 2027-01-02T03:34:53-08:00 (1798889693)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:01:58-08:00 (1798891318)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const vm = require("node:vm");
const tellIt = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error);
	}
};
exports.top = tellIt(() => vm.runInThisContext("1+1"));
exports.call = () => tellIt(() => vm.runInThisContext("1+1"));
