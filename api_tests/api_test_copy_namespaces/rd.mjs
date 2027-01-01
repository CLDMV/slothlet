/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_copy_namespaces/rd.mjs
 *	@Date: 2026-12-27T15:05:38-08:00 (1798412738)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:35:25-08:00 (1798824925)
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
export const keys = (path) => outcome(() => Object.keys(at(path)));
