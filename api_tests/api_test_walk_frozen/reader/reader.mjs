/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_walk_frozen/reader/reader.mjs
 *	@Date: 2026-12-27T17:28:32-08:00 (1798421312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:36-08:00 (1798825296)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";

const outcome = (read) => {
	try {
		return String(read());
	} catch (error) {
		return `refused ${error?.code ?? error?.name}`;
	}
};
const at = (path) => (path === "" ? self : path.split(".").reduce((value, key) => value[key], self));
// Every value the reads by name reach from a value, each read made on its own.
const walk = (value, seen = 0) => {
	if (value === null || typeof value !== "object" || seen > 5) return typeof value === "function" ? "fn" : String(value);
	return outcome(() =>
		Object.keys(value)
			.map((key) => `${key}=${outcome(() => walk(value[key], seen + 1))}`)
			.join(",")
	);
};
const paths = [
	"",
	"owner",
	"owner.vault",
	"owner.vault.object",
	"owner.vault.array",
	"owner.vault.instance",
	"owner.box",
	"owner.box.sealed",
	"owner.mixed",
	"owner.list",
	"owner.holder",
	"owner.deep",
	"owner.deep.inner",
	"owner.loose",
	"owner.written",
	"owner.planted",
	"owner.planted.frozen",
	"owner.planted.loose"
];

export const render = () => {
	const out = {};
	for (const path of paths) {
		const name = path === "" ? "self" : path;
		out[`${name} json`] = outcome(() => JSON.stringify(at(path)));
		out[`${name} toJSON`] = outcome(() => walk(at(path).toJSON()));
		out[`${name} entries`] = outcome(() => JSON.stringify(Object.entries(at(path))));
		out[`${name} spread`] = outcome(() => JSON.stringify({ ...at(path) }));
		out[`${name} walk`] = outcome(() => walk(at(path)));
		out[`${name} clone`] = outcome(() => JSON.stringify(structuredClone(at(path))));
		out[`${name} inspect`] = outcome(() => util.inspect(at(path), { depth: 8 }));
	}
	return out;
};
