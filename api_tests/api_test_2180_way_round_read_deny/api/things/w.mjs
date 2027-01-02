/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/things/w.mjs
 *	@Date: 2026-12-25T14:13:38-08:00 (1798236818)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T19:22:34-08:00 (1798255354)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Each shape of a member that leads back to its object, or to one above it, beside an ordinary member of the same shape.
 * @module api_test_2180_way_round_read_deny.api.things.w
 */
const open = () => "done";
const make = () => ({ conn: { open, v: 1 }, v: 1, open });

const x = make();
x.conn.self = x.conn;
x.conn.sib = { open, v: 1 };
x.me = x;
x.mesib = make();
x.conn.up = x;
x.conn.upsib = make();

const deep = { v: 1, open, a: {} };
deep.a.root = deep;
deep.a.rootsib = { v: 1, open };

class Held {
	constructor() {
		this.v = 1;
	}
	open() {
		return "done";
	}
}
const inst = new Held();
inst.self = inst;
inst.selfsib = new Held();

const fn = () => "done";
fn.v = 1;
fn.open = open;
fn.self = fn;
fn.selfsib = Object.assign(() => "done", { v: 1, open });

export default { x, deep, inst, fn };
