/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/cyclic-member-read-deny.test.vitest.mjs
 *	@Date: 2026-12-22T19:19:09-08:00 (1797995949)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T01:55:23-08:00 (1798278923)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read deny on a member whose value points back up its own object is held as on any other object member:
 * reading the member stays traversal, and a reader the rule names sees it as a value of its own.
 *
 * @description
 * The fixture's `things` module exports a data node holding a member whose value is the node itself, one whose value is
 * the node above it, and a reader module the rules name. A deny on everything beneath the node holding such a member
 * leaves it out of the node's listing, as it does a member holding an object of its own. The member itself reads and
 * describes, and what it answers is not the node: what lies beneath it is decided at the path walked. A function node
 * holding a member whose value is the function itself is listed whatever the read rules say. In eager and lazy mode, the
 * async and live runtime. The host, whom no rule names, reads and lists everything as plain JavaScript does.
 * @module tests/vitests/suites/permissions/cyclic-member-read-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2180_cyclic_member_deny/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** What is refused. */
const DENIED = { threw: "PERMISSION_DENIED" };

/** The member of the data node that points back up to the node itself, and the one that points to the node above it. */
const SELF = "things.x.conn.self";
const UP = "things.x.conn.up";
const CONN = "things.x.conn";

/**
 * Boot the fixture with the reader denied the reads the rules name.
 * @param {object[]} rules - The rules.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The api.
 */
async function boot(rules, mode, runtime) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		permissions: { mode: "on", policy: "allow", rules }
	});
	await api.things;
	await api.reader;
	return api;
}

describe.each(CONFIGS)("a deny on a member that points back up its object ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot with a deny on a member's own path, or on everything beneath the node holding it.
	 * @param {"exact"|"beneath"} shape - Which path the deny names.
	 * @param {string} path - The member's path, or the node's for `beneath`.
	 * @returns {Promise<object>} The api.
	 */
	async function denied(shape, path) {
		const target = shape === "exact" ? path : `${path}.**`;
		api = await boot([{ caller: "reader.**", target: `${target}:read`, effect: "deny" }], mode, runtime);
		return api;
	}

	it("the listing leaves the member the deny names out, and lists the rest as their own reads answer", async () => {
		await denied("exact", SELF);
		expect(await api.reader.keysAt(CONN)).toEqual(["open", "hidden", "up"]);
		await denied("beneath", CONN);
		expect(await api.reader.keysAt(CONN)).toEqual(["open"]);
		await denied("exact", UP);
		expect(await api.reader.keysAt(CONN)).toEqual(["open", "hidden", "self"]);
	});

	it("reading the member itself stays traversal where the listing leaves it out", async () => {
		await denied("exact", SELF);
		expect(await api.reader.readAt(SELF)).toEqual({ ref: SELF });
		await denied("beneath", CONN);
		expect(await api.reader.readAt(SELF)).toEqual({ ref: SELF });
	});

	it("the member is described, holding a value other than the node, where the listing leaves it out", async () => {
		await denied("exact", SELF);
		expect(await api.reader.describeAt(CONN, "self")).toEqual({ described: true, kind: "value", value: "other" });
		await denied("beneath", CONN);
		expect(await api.reader.describeAt(CONN, "self")).toEqual({ described: true, kind: "value", value: "other" });
	});

	it("a member pointing further up, to the node above its object, reads and describes as a value of its own", async () => {
		await denied("exact", UP);
		expect(await api.reader.readAt(UP)).toEqual({ ref: UP });
		expect(await api.reader.describeAt(CONN, "up")).toEqual({ described: true, kind: "value", value: "other" });
	});

	it("a member the deny does not name still reads, lists and describes (exact)", async () => {
		await denied("exact", SELF);
		expect(await api.reader.readAt("things.x.conn.hidden")).toEqual({ ref: "things.x.conn.hidden" });
		expect(await api.reader.describeAt(CONN, "hidden")).toEqual({ described: true, kind: "value", value: "other" });
		expect(await api.reader.readAt("things.x.conn.open")).toEqual({ ref: "things.x.conn.open" });
	});

	it("a member the deny covers is refused as a read and withheld as a description (beneath)", async () => {
		await denied("beneath", CONN);
		expect(await api.reader.readAt("things.x.conn.hidden")).toEqual(DENIED);
		expect(await api.reader.describeAt(CONN, "hidden")).toBe(null);
	});

	it("the function member its node points back at is listed whatever the read rules say, and reads and describes as a value of its own", async () => {
		await denied("exact", "things.fn.self");
		expect(await api.reader.keysAt("things.fn")).toEqual(["name2", "self"]);
		expect(await api.reader.readAt("things.fn.self")).toEqual({ ref: "things.fn.self" });
		expect(await api.reader.describeAt("things.fn", "self")).toEqual({ described: true, kind: "value", value: "other" });
		await denied("beneath", "things.fn");
		expect(await api.reader.keysAt("things.fn")).toEqual(["self"]);
		expect(await api.reader.readAt("things.fn.self")).toEqual({ ref: "things.fn.self" });
		expect(await api.reader.describeAt("things.fn", "self")).toEqual({ described: true, kind: "value", value: "other" });
	});

	it("a member of the function node the deny covers is refused as a read and withheld as a description", async () => {
		await denied("beneath", "things.fn");
		expect(await api.reader.readAt("things.fn.name2")).toEqual(DENIED);
		expect(await api.reader.describeAt("things.fn", "name2")).toBe(null);
	});

	it("with no rule, the back-reference reads, lists and describes as it does", async () => {
		api = await boot([], mode, runtime);
		expect(await api.reader.keysAt(CONN)).toEqual(["open", "hidden", "self", "up"]);
		expect(await api.reader.readAt(SELF)).toEqual({ ref: SELF });
		expect(await api.reader.describeAt(CONN, "self")).toEqual({ described: true, kind: "value", value: "things.x.conn" });
		expect(await api.reader.readAt(UP)).toEqual({ ref: UP });
		expect(await api.reader.describeAt(CONN, "up")).toEqual({ described: true, kind: "value", value: "things.x" });
		expect(await api.reader.keysAt("things.fn")).toEqual(["name2", "self"]);
		expect(await api.reader.readAt("things.fn.self")).toEqual({ ref: "things.fn.self" });
		expect(await api.reader.describeAt("things.fn", "self")).toEqual({ described: true, kind: "value", value: "things.fn" });
	});

	it("the host, whom no rule names, reads, lists and describes the member as plain JavaScript does", async () => {
		await denied("exact", SELF);
		const conn = api.things.x.conn;
		expect(Object.keys(conn)).toEqual(["open", "hidden", "self", "up"]);
		expect(conn.self).toBe(conn);
		expect(Reflect.getOwnPropertyDescriptor(conn, "self")).toBeDefined();
	});
});

describe.each(CONFIGS)("a deny on the way round when the api root is callable ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("refuses what the denies name beneath the way round and on the ordinary member, and leaves the object's own", async () => {
		api = await slothlet({
			base: resolve("api_tests/api_test_2180_callable_root_deny/api"),
			mode,
			runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "reader.**", target: "things.x.conn.self:read", effect: "deny" },
					{ caller: "reader.**", target: "things.x.conn.other:read", effect: "deny" }
				]
			}
		});
		await api.things;
		await api.reader;
		expect(await api.reader.secret()).toEqual(DENIED);
		expect(await api.reader.other()).toEqual(DENIED);
		expect(await api.reader.plain()).toBe("s");
		expect(await api.reader.open()).toBe("o");
	});

	it("decides a deny on a name the object's own path lets a shallower allow cover", async () => {
		// The allow covers one segment beneath the object, so it wins at the object's own path and loses beneath the
		// member: the deny on the name must refuse there whatever order the rules stand in, and with a condition on it.
		const rules = (flip, condition) => [
			condition
				? { caller: "reader.**", target: "**.secret:read", effect: "deny", condition: () => true }
				: { caller: "reader.**", target: "**.secret:read", effect: "deny" },
			{ caller: "reader.**", target: "things.x.conn.*:read", effect: "allow" }
		];
		const boot = async (flip, condition) => {
			await api?.shutdown?.();
			api = await slothlet({
				base: resolve("api_tests/api_test_2180_callable_root_deny/api"),
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: rules(flip, condition) }
			});
			await api.things;
			await api.reader;
		};
		await boot(false, false);
		expect(await api.reader.plain()).toBe("s");
		expect(await api.reader.other()).toEqual(DENIED);
		expect(await api.reader.secret()).toEqual(DENIED);
		expect(await api.reader.up()).toEqual(DENIED);
		// The refused name is left out of the member's listing, and its descriptor answers as no descriptor does.
		expect(await api.reader.keysSelf()).not.toContain("secret");
		expect(await api.reader.descSecret()).toBe("undef");
		await boot(true, false);
		expect(await api.reader.plain()).toBe("s");
		expect(await api.reader.other()).toEqual(DENIED);
		expect(await api.reader.secret()).toEqual(DENIED);
		expect(await api.reader.up()).toEqual(DENIED);
		await boot(false, true);
		expect(await api.reader.plain()).toBe("s");
		expect(await api.reader.other()).toEqual(DENIED);
		expect(await api.reader.secret()).toEqual(DENIED);
		expect(await api.reader.up()).toEqual(DENIED);
	});
});
