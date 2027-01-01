/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/result-view-members.test.vitest.mjs
 *	@Date: 2026-12-25T23:27:51-08:00 (1798270071)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:41-08:00 (1798825601)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a serialized value hands its reader: every member is the reader's view of it, or the value itself.
 *
 * Expectations come from plain JavaScript (a plain twin of the fixture) and docs/PERMISSIONS.md: a refused member is
 * absent, a refused array element is `null`, a getter is listed only for a caller that may read and call its path.
 */
import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_result_members");
const matrix = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const attribution of ["precise", "fast"]) matrix.push({ mode, runtime, attribution });
const deny = (target) => ({ caller: "reader.**", target, effect: "deny" });
const allow = (target) => ({ caller: "reader.**", target, effect: "allow" });

describe.each(matrix)("members of a serialized value ($mode, $runtime, $attribution)", ({ mode, runtime, attribution }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async (rules, policy = "allow", mounts = ["owner", "reader"]) => {
		await api?.shutdown();
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy, caller: { attribution }, rules }
		});
		for (const id of mounts) {
			await api.slothlet.api.add(id, join(FIXTURE, id), { id });
			await api[id];
		}
	};
	const everywhere = async (check) => {
		await check("outside a run");
		for (const isolation of ["full", "partial"])
			await api.slothlet.context.scope({ context: { n: 1 }, isolation, fn: () => check(`${isolation} run`) });
	};

	it.each(["owner.instance", "owner.two", "owner.plain", "owner.array", "owner.url", "owner.result", "owner.proxied"])(
		"everything reachable from the result of %s is data or a view",
		async (path) => {
			for (const rules of [[], [deny("owner.*.items.1.v"), deny("owner.*.list.1.v"), deny("owner.array.0.v")]]) {
				await load(rules);
				await everywhere(async (where) => {
					const { seen, own } = await api.reader.reach(path);
					expect(own, where).toEqual([]);
					expect(seen, where).toBeGreaterThan(1);
				});
			}
		}
	);

	it("an array field of a class instance is the array's view, as every object member is", async () => {
		await load([deny("owner.instance.items.1.v")]);
		await everywhere(async (where) => {
			expect(await api.reader.isList("owner.instance", "items"), where).toBe(true);
			expect(JSON.parse(await api.reader.json("owner.instance")).items, where).toEqual([{ v: "a" }, {}]);
		});
	});

	it("an array field is a list for a reader allowed one element of it alone", async () => {
		await load([allow("owner.instance.toJSON"), allow("owner.instance.items.0.**")], "deny");
		expect(await api.reader.isList("owner.instance", "items")).toBe(true);
	});

	it("an array held at two paths is decided at the path it is read at", async () => {
		await load([deny("owner.two.inner.list.1.v")]);
		await everywhere(async (where) =>
			expect(JSON.parse(await api.reader.json("owner.two")), where).toEqual({
				list: [{ v: "a" }, { v: "b" }],
				inner: { list: [{ v: "a" }, {}] }
			})
		);
		await load([deny("owner.two.list.1.v")]);
		await everywhere(async (where) =>
			expect(JSON.parse(await api.reader.json("owner.two")), where).toEqual({
				list: [{ v: "a" }, {}],
				inner: { list: [{ v: "a" }, { v: "b" }] }
			})
		);
	});

	it("an array reached again through its own element is read as the array itself is", async () => {
		await load([deny("circle.loop.0")], "allow", ["circle", "reader"]);
		await everywhere(async (where) => {
			const [node, view, other] = await api.reader.through();
			expect(node, where).toBe("PERMISSION_DENIED");
			expect(view, where).toBe(node);
			expect(other, where).toBe("L1");
			expect(await api.reader.json("circle.loop"), where).toBe("TypeError");
		});
	});

	it("self serializes a module in a run as outside one, for a reader allowed reads alone", async () => {
		await load([allow("**:read"), allow("owner.*.toJSON"), allow("owner.*.*.toJSON")], "deny");
		const outside = await api.reader.pick("proxied");
		await everywhere(async (where) => expect(await api.reader.pick("proxied"), where).toBe(outside));
		expect(outside).toContain('"a":1');
	});

	it("a URL a node holds serializes as its address in a run", async () => {
		await load([allow("owner.**:write")]);
		await everywhere(async (where) => expect(await api.reader.json("owner.url"), where).toBe('{"u":"http://example.com/x","pub":1}'));
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				expect(await api.reader.write("owner.url", "pub", 2)).toBe("written");
				expect(await api.reader.json("owner.url")).toBe('{"u":"http://example.com/x","pub":2}');
			}
		});
	});

	it("a result can be frozen, sealed and redefined by who may write to it, as a plain object can", async () => {
		await load([allow("owner.**:write"), deny("owner.result.hidden"), deny("owner.result.list.1")]);
		expect(await api.reader.redefined("owner.result")).toBe(2);
		expect(await api.reader.sealed("owner.result")).toBe(true);
		await load([allow("owner.**:write"), deny("owner.result.hidden"), deny("owner.result.list.1")]);
		expect(await api.reader.frozen("owner.result")).toEqual([true, '{"a":1,"list":["a",null],"o":{"x":1}}', "TypeError"]);
		await load([]);
		expect(Object.isFrozen(Object.freeze(api.owner.result.toJSON()))).toBe(true);
	});

	it("a result the host froze is printed for a reader without what the rules refuse it", async () => {
		await load([deny("owner.result.hidden")]);
		const text = await api.reader.printed(Object.freeze(api.owner.result.toJSON()));
		expect(text).toContain("a: 1");
		expect(text).not.toContain("'H'");
	});

	it("printing a result shows the members its reader may read", async () => {
		await load([deny("owner.result.hidden"), deny("owner.result.list.1")]);
		const text = await api.reader.print("owner.result");
		expect(text).toContain("a: 1");
		expect(text).toContain("x: 1");
		expect(text).not.toContain("'H'");
		expect(text).not.toContain("'S'");
	});

	it("a clone of a list keeps its length when the last element is refused", async () => {
		await load([deny("owner.tail.list.1")]);
		expect(await api.reader.cloned("owner.tail")).toBe(2);
	});

	it("a getter is listed only for a reader that may read and call its path", async () => {
		await load([allow("**:read")], "deny");
		expect(await api.reader.keys("owner.getter")).toEqual(["pub"]);
		await load([deny("owner.getter.g:call")]);
		expect(await api.reader.keys("owner.getter")).toEqual(["pub"]);
		await load([]);
		expect(await api.reader.keys("owner.getter")).toEqual(["pub", "g"]);
	});

	it("a getter of a value toJSON made is decided as a node's getter is: read and call of its path", async () => {
		await load([deny("owner.made.g:call")]);
		await everywhere(async (where) => {
			expect(await api.reader.viewed("owner.made"), where).toEqual({ read: undefined, keys: ["pub"], json: '{"pub":1}' });
		});
		await load([]);
		await everywhere(async (where) => {
			expect(await api.reader.viewed("owner.made"), where).toEqual({ read: "G", keys: ["pub", "g"], json: '{"pub":1,"g":"G"}' });
		});
	});

	it("a Promise in a value that also holds a function of the api can be awaited", async () => {
		await load([]);
		await everywhere(async (where) => {
			expect(await api.reader.settled("owner.awaited"), where).toBe(7);
		});
	});

	it("self and the node write a module's Proxy alike", async () => {
		for (const target of ["owner.proxied.p", "owner.proxied.p.*", "owner.proxied.p.**", "owner.proxied.p.b"]) {
			await load([deny(target)]);
			expect(await api.reader.pick("proxied"), target).toBe(await api.reader.json("owner.proxied"));
		}
	});
});
