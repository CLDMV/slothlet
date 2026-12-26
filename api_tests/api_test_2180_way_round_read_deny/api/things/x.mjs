/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_read_deny/api/things/x.mjs
 *	@Date: 2026-12-25T08:21:00-08:00 (1798215660)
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
 * Objects, a class instance, an array and a function that each hold a member leading back to themselves, beside an
 * ordinary member of the same shape to compare with.
 * @module api_test_2180_way_round_read_deny.api.things.x
 */
const make = () => ({
	secret: "s",
	public: "p",
	__priv: "x",
	open() {
		return "opened";
	},
	peek(o) {
		return o.secret;
	},
	is(o) {
		return o === this;
	},
	who() {
		return this.secret;
	},
	async whoLater() {
		await null;
		return this.secret;
	},
	whoThen() {
		return Promise.resolve().then(() => this.secret);
	},
	whoTimer() {
		return new Promise((done) =>
			setTimeout(() => {
				try {
					done(this.secret);
				} catch (error) {
					done(error.code ?? "threw");
				}
			}, 1)
		);
	},
	giveThis() {
		return this;
	},
	keep() {
		return () => this.secret;
	},
	handCb(cb) {
		return cb(this);
	},
	handGet(cb) {
		return cb(() => this.secret);
	},
	get got() {
		return this.secret;
	},
	set put(value) {
		this.seen = `${value}${this.secret}`;
	},
	child: {
		v: 1,
		go() {
			return "gone";
		}
	}
});

const conn = make();
conn.seen = "";
conn.other = make();
conn.other.seen = "";
conn.self = conn;
conn.child.parent = conn;

/** An object that holds itself, closed by `close`. */
const closed = (close) => {
	const object = {
		secret: "s",
		open() {
			return "opened";
		},
		other: { secret: "s" }
	};
	object.self = object;
	return close(object);
};

/** The same object holding no way round, to compare a closed one with. */
const sibling = (close) =>
	close({
		secret: "s",
		free: "s",
		open() {
			return "opened";
		},
		other: { secret: "s" }
	});

class Kept {
	constructor() {
		this.secret = "s";
		this.self = this;
	}
	who() {
		return this.secret;
	}
	get got() {
		return this.secret;
	}
}
const kept = new Kept();
kept.other = new Kept();

const arr = [1, 2];
arr.push(arr);
arr.push([1, 2, [1]]);

const fn = () => "called";
fn.secret = "s";
fn.self = fn;
const other = () => "called";
other.secret = "s";
other.self = other;
fn.other = other;

/** An object closed by `close`, reached again through a member of an open one beneath it. */
const turning = (close) => {
	const object = { kid: { v: 1 }, fixed: { w: 1 }, other: { kid: { v: 1 }, fixed: { w: 1 } } };
	object.kid.up = object;
	return close(object);
};

/** An object that can be changed, holding itself and an ordinary member that can't be replaced. */
const pinned = { secret: "s", open: () => "opened" };
for (const [key, value] of [
	["self", pinned],
	["other", { secret: "s" }]
])
	Object.defineProperty(pinned, key, { value, enumerable: true });

export default {
	conn,
	turnfrozen: turning(Object.freeze),
	turnsealed: turning(Object.seal),
	turnopen: turning((object) => object),
	pinned,
	sealed: closed(Object.seal),
	frozen: closed(Object.freeze),
	noext: closed(Object.preventExtensions),
	kept,
	arr,
	fn,
	sealedsib: sibling(Object.seal),
	frozensib: sibling(Object.freeze),
	noextsib: sibling(Object.preventExtensions)
};
