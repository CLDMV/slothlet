/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_serialize/reader/reader.mjs
 *	@Date: 2026-12-25T13:55:33-08:00 (1798235733)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:04:52-08:00 (1798236292)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";

const outcome = (read) => {
	try {
		return read();
	} catch (error) {
		return error?.code ?? error?.name;
	}
};
const at = (path) => (path === "" ? self : path.split(".").reduce((value, key) => value[key], self));

export const json = () => outcome(() => JSON.stringify(self));
export const jsonOf = (path) => outcome(() => JSON.stringify(at(path)));
export const keys = () => outcome(() => Object.keys(self));
export const spread = () => outcome(() => Object.keys({ ...self }));
export const inspect = () => outcome(() => util.inspect(self));
export const reads = () =>
	outcome(() => ({ prototypeReads: at("owner.counter").prototypeReads, getterRuns: at("owner.counter").getterRuns }));
export const lastStack = () => outcome(() => at("owner.counter").lastStack);
export const read = (path) => outcome(() => at(path));
export const frozenOf = (path) => outcome(() => Object.isFrozen(at(path)));
// What the framework's own view of a namespace member answers a module, once a node's data holds it (the caller
// places the read gate's verdicts were checked against, planted by the owner module itself).
export const nsview = () => {
	const view = self.owner?.h;
	if (view === undefined || view === null) return { absent: true };
	return {
		readMember: outcome(() => typeof view.same),
		callOne: outcome(() => String(view.same(1, 1))),
		list: outcome(() => Object.keys(view).join(",")),
		json: outcome(() => JSON.stringify(view))
	};
};
