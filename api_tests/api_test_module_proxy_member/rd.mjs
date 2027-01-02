/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_member/rd.mjs
 *	@Date: 2026-12-27T12:30:00-08:00 (1798403400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:14-08:00 (1798825094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const outcome = (read) => {
	try {
		return read();
	} catch (error) {
		return error?.code ?? `${error?.name}: ${error?.message}`;
	}
};
const at = (path) => path.split(".").reduce((value, key) => value[key], self);

export const read = (path) => outcome(() => at(path));
export const call = (path) => outcome(() => at(path)());
export const json = (path) => outcome(() => JSON.stringify(at(path)));
export const selfForm = () => outcome(() => JSON.stringify(self));

export const keys = (path) => outcome(() => Object.keys(at(path)).join());
export const spread = (path) => outcome(() => Object.keys({ ...at(path) }).join());
export const described = (path) =>
	outcome(() => ["secret", "open", "fn", "nested"].filter((key) => Object.getOwnPropertyDescriptor(at(path), key) !== undefined).join());
export const kind = (path) => outcome(() => typeof at(path));
