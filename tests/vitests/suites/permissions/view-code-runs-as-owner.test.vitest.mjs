/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/view-code-runs-as-owner.test.vitest.mjs
 *	@Date: 2026-12-28T03:19:03-08:00 (1798456743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:49-08:00 (1798825609)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whose rights the code a serialized value holds runs with (#1950, #2442).
 * @description
 * Code belongs to the module that supplied it (docs/PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller").
 * A `toJSON`, a method, a getter or a Proxy trap held in a module's data reads with that module's rights when another
 * module serializes or calls it, and the code a reader handed in reads with the reader's. Each row gives the same answer
 * outside a run, in a run, in a run in a run and in a partial scope.
 * @module tests/vitests/suites/permissions/view-code-runs-as-owner
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_view_code_owner");

const matrix = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const attribution of ["precise", "fast"]) matrix.push({ mode, runtime, attribution });

const deny = (caller, target) => ({ caller, target, effect: "deny" });
const BASE = [deny("mb.**", "vault.forOwner"), deny("ow.**", "vault.forReader")];
const EVERYWHERE = ["outside a run", "in a run", "in a run in a run", "in a partial scope"];
const NOT_NESTED = EVERYWHERE.filter((place) => place !== "in a run in a run");

describe.each(matrix)("code a serialized value holds ($mode, $runtime, $attribution)", ({ mode, runtime, attribution }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Load a fresh api with the given rules.
	 * @param {Array<object>} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	const load = async (rules) => {
		await api?.shutdown();
		api = await slothlet({
			base: join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "allow", caller: { attribution }, rules }
		});
		for (const [at, dir] of [
			["ow", "ow"],
			["mb", "mb"],
			["vault", "vault"],
			["third", "third"],
			["top", "top"],
			["top.sub", "sub"]
		])
			await api.slothlet.api.add(at, join(FIXTURE, dir), { id: at });
		for (const node of [api.ow, api.mb, api.vault, api.third, api.top, api.top.sub]) await node;
	};
	const run = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
	const places = {
		"outside a run": (fn) => fn(),
		"in a run": (fn) => run(fn),
		"in a run in a run": (fn) => run(() => run(fn)),
		"in a partial scope": (fn) => api.slothlet.context.scope({ context: { t: 1 }, isolation: "partial", fn })
	};
	/**
	 * What a call answers in each place, each in an api of its own: its answer, or `PERMISSION_DENIED`.
	 * @param {Array<object>} rules - The permission rules.
	 * @param {function(): *} call - What is asked.
	 * @returns {Promise<object>} The answer by place.
	 */
	const answers = async (rules, call) => {
		const out = {};
		for (const place of EVERYWHERE) {
			await load(rules);
			try {
				out[place] = await places[place](async () => await call());
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED" && !String(error?.message).includes("PERMISSION_DENIED")) throw error;
				out[place] = "PERMISSION_DENIED";
			}
		}
		return out;
	};
	const all = (answer) => Object.fromEntries(EVERYWHERE.map((place) => [place, answer]));

	it.each([
		["an element of an array field", "eltIn", '{"arr":["OWNER-ONLY"]}'],
		["an element of an array", "elt", '["OWNER-ONLY"]'],
		["an object member", "mem", '{"m":"OWNER-ONLY"}'],
		["a getter in an element of an array field", "got", '{"arr":[{"s":"OWNER-ONLY"}]}'],
		["a getter in an object member", "gm", '{"m":{"s":"OWNER-ONLY"}}'],
		["a Proxy in an element of an array field", "prox", '{"arr":[{"s":"OWNER-ONLY"}]}'],
		["a Map with a toJSON of its own", "map", '{"arr":["OWNER-ONLY"]}'],
		["a class instance in an element of an array field", "cls", '{"arr":["OWNER-ONLY"]}'],
		["a class instance in an object member", "clsM", '{"m":"OWNER-ONLY"}']
	])("serializes with the owner's rights: %s", async (_, name, expected) => {
		expect(await answers(BASE, () => api.mb.json(name))).toEqual(all(expected));
		expect(await answers(BASE, () => JSON.stringify(api.ow[name]))).toEqual(all(expected));
	});

	it("serializes a toJSON beside a refused element with the owner's rights", async () => {
		const rules = [...BASE, deny("mb.**", "ow.refusedBeside.1")];
		expect(await answers(rules, () => api.mb.json("refusedBeside"))).toEqual(all('["OWNER-ONLY",null]'));
	});

	it.each(["call-mapGet", "call-toJSON", "read-got", "read-gm", "call-methM"])(
		"runs what the reader calls or reads with the owner's rights: %s",
		async (operation) => {
			expect(await answers(BASE, () => api.mb.run(operation))).toEqual(all("OWNER-ONLY"));
		}
	);

	it.each([
		["call-setHas", "OWNER-ONLY"],
		["keys-trap", "s"],
		["has-trap", true],
		["desc-trap", 0]
	])("runs a module's own Set method and Proxy trap with the owner's rights: %s", async (operation, expected) => {
		expect(await answers(BASE, () => api.mb.run(operation))).toEqual(all(expected));
	});

	it.each([
		["handed in", "give", '{"arr":["READER-ONLY"]}'],
		["handed in deeper", "giveDeep", '{"arr":[{"d":"READER-ONLY"}]}']
	])("runs the reader's own code with the reader's rights: %s", async (_, give, expected) => {
		const call = async () => (await api.mb[give](), api.mb.json("kept"));
		expect(await answers(BASE, call)).toEqual(all(expected));
	});

	it.each(["give", "giveDeep"])("refuses a third module's code the reader could not run itself: %s", async (give) => {
		const call = async () => (await api.third[give](), api.mb.json("kept"));
		expect(await answers(BASE, call)).toEqual(all("PERMISSION_DENIED"));
	});

	it("serializes a toJSON the owner wrote while running as the owner's", async () => {
		const call = async () => (await api.mb.write(), api.mb.json("kept"));
		expect(await answers(BASE, call)).toEqual(all('{"arr":["OWNER-ONLY"]}'));
	});

	it.each([
		["through self", "write", EVERYWHERE],
		["through its variable", "writeRaw", NOT_NESTED],
		["through its own keep", "handOwn", NOT_NESTED]
	])("serializes a toJSON the owner wrote %s as the owner's, written there or before", async (_, write, writtenThere) => {
		const serialize = () => api.mb.json("kept");
		const there = await answers(BASE, async () => (await api.ow[write](), serialize()));
		for (const place of writtenThere) expect(there[place], place).toBe('{"arr":["OWNER-ONLY"]}');
		for (const place of NOT_NESTED) {
			await load(BASE);
			await api.ow[write]();
			expect(await places[place](async () => await serialize()), place).toBe('{"arr":["OWNER-ONLY"]}');
		}
	});

	it("takes the module of the path, not of the node being serialized", async () => {
		const rules = [deny("mb.**", "vault.forOwner"), deny("top", "vault.forOwner")];
		expect(await answers(rules, () => api.mb.top())).toEqual(all('{"v":1,"sub":{"eltIn":{"arr":["OWNER-ONLY"]}}}'));
	});

	it("still refuses a reader denied the call of a toJSON", async () => {
		const rules = [...BASE, deny("mb.**", "ow.eltIn.arr.0.toJSON:call")];
		expect(await answers(rules, () => api.mb.json("eltIn"))).toEqual(all("PERMISSION_DENIED"));
	});

	it("serializes a Proxy whose get answers a value where its target holds an object", async () => {
		// In a run in a run the walk takes the member from the outer run's data, so a refused member is left out.
		const expected = { ...all('{"x":{"k":"GOTX"}}'), "in a run in a run": "{}" };
		expect(await answers([deny("mb.**", "ow.syn.*")], () => api.mb.json("syn"))).toEqual(expected);
	});

	it("raises the refusal the Proxy's own get meets, where the get runs", async () => {
		const rules = [deny("mb.**", "ow.syn2.*"), deny("ow.**", "vault.forReader")];
		// In a run in a run the walk takes the member from the outer run's data: the get does not run and the refused
		// member is left out.
		const expected = { ...all("PERMISSION_DENIED"), "in a run in a run": "{}" };
		expect(await answers(rules, () => api.mb.json("syn2"))).toEqual(expected);
	});

	it("writes a refused element of a handed array as null where the array may be read, and refuses a refused array", async () => {
		const handed = () => api.mb.handed(api.ow.listed);
		expect(await answers([deny("mb.**", "ow.listed.1")], handed)).toEqual(all('["L0",null]'));
		const whole = [deny("mb.**", "ow.**")];
		expect(await answers(whole, handed)).toEqual(all("PERMISSION_DENIED"));
		const parent = await answers(whole, () => api.mb.namespace());
		for (const place of EVERYWHERE) expect(parent[place], place).not.toContain("L0");
	});
});
