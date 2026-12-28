/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/things/fam.mjs
 *	@Date: 2026-12-27T13:53:17-08:00 (1798408397)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T18:17:34-08:00 (1798424254)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

// An object with `n` members that each point back to it, beside six plain ones.
const family = (n) => {
	const t = { secret: "s", pub: "p" };
	for (let i = 0; i < 6; i++) t[`n${i}`] = i;
	for (let i = 0; i < n; i++) t[`k${i}`] = { v: i, parent: t };
	return t;
};
// As `family`, with each member also pointing at every other one.
const web = (n) => {
	const t = family(n);
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) t[`k${i}`][`o${j}`] = t[`k${j}`];
	return t;
};

// One class instance held twice, a member beneath it leading back to it.
class Held {
	constructor() {
		this.v = 1;
		this.n = { up: this };
	}
}
const held = new Held();
const twice = { pub: "p", a: held, b: held };
twice.k0 = { parent: twice };

const two = { secret: "s", pub: "p" };
two.k0 = { v: 0, parent: two, up: two };

const lst = { secret: "s", pub: "p" };
lst.list = [lst, { z: 1 }];

// A getter that reads another module's data.
const got = {
	v: 1,
	get peek() {
		return self.things.vault.box.secret;
	}
};
got.k0 = { parent: got };

export default {
	star4: family(4),
	star8: family(8),
	star12: family(12),
	star16: family(16),
	star40: family(40),
	web4: web(4),
	twice,
	two,
	lst,
	got
};
