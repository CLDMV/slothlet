/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_print_cycles/v/obj.mjs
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
 * @fileoverview Values whose members lead back to them, to a value above them or round a ring, for a module to print.
 * @module api_test_module_print_cycles.v.obj
 */

import util from "node:util";

export const me = { v: 1 };
me.self = me;

export const up = { v: 1, kid: { w: 2, deep: { x: 3 } } };
up.kid.up = up;
up.kid.deep.top = up;
up.kid.deep.over = up.kid;

export const ring = { a: { n: 1 }, b: { n: 2 } };
ring.a.next = ring.b;
ring.b.next = ring.a;

export const list = [1, { k: 1 }];
list.push(list);
list[1].list = list;

export const held = { rows: [{ id: 1 }, { id: 2 }] };
held.rows[0].owner = held;
held.rows[1].rows = held.rows;

const shared = { x: 1, y: { z: 2 } };
export const twice = { a: shared, b: shared, c: { again: shared } };

export const two = { p: { n: 1 }, q: { n: 2 } };
two.p.me = two.p;
two.q.me = two.q;
two.p.top = two;

export const bare = Object.assign(Object.create(null), { v: 1, kid: Object.create(null) });
bare.kid.up = bare;

export const frozen = { v: 1, kid: { w: 2 } };
frozen.kid.up = frozen;
Object.freeze(frozen.kid);
Object.freeze(frozen);

const behind = { v: 1, kid: { w: 2 } };
export const own = new Proxy(behind, {});
behind.kid.up = own;

export const got = {
	v: 1,
	get me() {
		return this;
	},
	kid: { w: 2 }
};
got.kid.up = got;

export const mixed = { when: new Date(0), at: new URL("https://example.com/x"), re: /a/g, n: null, u: undefined, s: "t", kid: {} };
mixed.kid.up = mixed;

export const itself = {
	v: 1,
	[util.inspect.custom]() {
		return this;
	}
};
itself.me = itself;

export const text = {
	v: 1,
	[util.inspect.custom]() {
		return "own text";
	}
};
text.me = text;
