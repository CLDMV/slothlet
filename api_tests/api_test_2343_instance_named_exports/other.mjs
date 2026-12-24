/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_named_exports/other.mjs
 *	@Date: 2026-12-23T11:00:00-08:00 (1798052400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:00:00-08:00 (1798052400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// The module that reads, calls, writes and prints the instances.
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

const at = (path) => path.split(".").reduce((node, key) => node[key], self);
const answer = (code) => {
	try {
		return code();
	} catch (error) {
		return error.code ?? error.name;
	}
};

export function read(path) {
	return answer(() => at(path));
}

export function call(path) {
	return answer(() => at(path)());
}

export function write(path, key, value) {
	return answer(() => {
		at(path)[key] = value;
		return at(path)[key];
	});
}

export function print(path, depth) {
	return answer(() => util.inspect(at(path), { depth }));
}
