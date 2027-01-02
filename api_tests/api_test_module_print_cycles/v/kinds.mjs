/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_print_cycles/v/kinds.mjs
 *	@Date: 2026-12-23T11:53:52-08:00 (1798055632)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:53:52-08:00 (1798055632)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Class instances, functions and built-in containers whose members lead back to them, for a module to print.
 * @module api_test_module_print_cycles.v.kinds
 */

import util from "node:util";

const C = util.inspect.custom;

class Tree {
	constructor() {
		this.v = 1;
		this.me = this;
		this.kid = { up: this };
	}
	grow() {
		return this;
	}
}

class Guard {
	constructor() {
		this.v = 1;
		this.me = this;
		this.kid = { up: this };
	}
	[C]() {
		return this;
	}
}

class Bag extends Map {
	[C]() {
		return this;
	}
}

export const tree = new Tree();
export const guard = new Guard();

export function tool() {
	return "tool";
}
tool.me = tool;

export const verbs = {
	run() {
		return "run";
	}
};
verbs.run.owner = verbs;

export const map = new Map([["n", 1]]);
map.set("me", map);
map.set("o", { map });

export const set = new Set([1]);
set.add(set);
set.add([set]);

export const holds = { map: new Map(), set: new Set(), list: [] };
holds.map.set("up", holds);
holds.map.set(holds, "key");
holds.set.add(holds);
holds.list.push(holds);

export const bag = new Bag([["n", 1]]);
bag.set("me", bag);
