/**
 * @fileoverview What a walk of a module's own Proxy answers a reader refused the Proxy itself, or one member of it.
 *
 * @description
 * Reading through a Proxy a node holds is a call of the node (docs/PERMISSIONS.md), so a reader denied that call is
 * refused the listing, the description and the serialization in a run too, never told there is nothing there. A deny on a
 * member leaves that member out. The answers do not depend on whether the reader listed or read first, and a getter
 * answering the Proxy answers as the member holding one. A plain object runs no code of the module's: it only leaves
 * members out.
 * @module tests/vitests/suites/permissions/proxy-holder-walk
 */

import { describe, it, expect, afterEach } from "vitest";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { inContext } from "../../setup/getter-data-twin.mjs";
import { loadHolders } from "../../setup/proxy-holder-walk.mjs";

const REFUSED = "PERMISSION_DENIED";
const RUNS = ["inside a full run", "inside a nested full run"];
const EVERYWHERE = ["outside a run", ...RUNS];

describe.each(getMatrixConfigs({}))("walking a module's own Proxy > Config: $name", ({ config }) => {
	let api;
	afterEach(async () => {
		await api?.shutdown();
		api = undefined;
	});
	const walk = async (key, denied, context, names) => {
		api = await loadHolders(config, denied);
		return inContext(api, context, () => api.user.walk(key, names));
	};

	describe.each(["p", "g"])("own.%s", (key) => {
		describe.each([`own.${key}:call`, `own.${key}`])("denied %s", (target) => {
			it.each(RUNS)("%s, a listing is refused, not answered empty", async (context) => {
				expect(await walk(key, [target], context, ["list", "spread"])).toEqual([REFUSED, REFUSED]);
			});
			it.each(EVERYWHERE)("%s, JSON holds nothing of it, listed first or not", async (context) => {
				const answers = await walk(key, [target], context, ["json", "list", "json"]);
				expect([answers[0], answers[2]].join()).not.toMatch(/value|deep/);
				if (context !== "inside a nested full run") expect([answers[0], answers[2]]).toEqual([REFUSED, REFUSED]);
			});
		});

		// docs/PERMISSIONS.md: what a rule denies stays out of the JSON, which never throws for a member the reader did not
		// name: the Proxy is there with nothing in it, and what stands beside it keeps its content.
		it.each(EVERYWHERE)("%s, the JSON of the object holding it holds nothing of it under a deny on its call", async (context) => {
			const [json] = await walk(key, [`own.${key}:call`], context, ["parentJson"]);
			expect(JSON.parse(json)[key]).toEqual({});
			expect(JSON.parse(json)).toHaveProperty("o.s", "value");
		});
		it.each(RUNS)("%s, a deny on the call refuses the description of a member", async (context) => {
			expect(await walk(key, [`own.${key}:call`], context, ["describe"])).toEqual([REFUSED]);
		});
		it.each(EVERYWHERE)("%s, a value denied beside the call is described as absent, and the read is refused", async (context) => {
			expect(await walk(key, [`own.${key}:call`, `own.${key}.s`], context, ["describe", "read"])).toEqual(["none", REFUSED]);
		});
		it.each(EVERYWHERE)("%s, a read below an object denied beside the call is refused", async (context) => {
			expect(await walk(key, [`own.${key}:call`, `own.${key}.inner`], context, ["readBelow"])).toEqual([REFUSED]);
		});
		it.each(EVERYWHERE)("%s, a deny on one member leaves it out of the listing and the JSON", async (context) => {
			const [listed, json] = await walk(key, [`own.${key}.inner`], context, ["list", "json"]);
			expect(listed).toBe("s,fn");
			expect(JSON.parse(json)).toEqual({ s: "value" });
		});
		it.each(EVERYWHERE)(
			"%s, the read below a denied member answers the same whether the listing or the read came first",
			async (context) => {
				expect(await walk(key, [`own.${key}.inner`], context, ["list", "readBelow", "readBelow"])).toEqual(["s,fn", "deep", "deep"]);
				await api.shutdown();
				expect(await walk(key, [`own.${key}.inner`], context, ["readBelow", "list", "readBelow"])).toEqual(["deep", "s,fn", "deep"]);
			}
		);
	});

	it.each(EVERYWHERE)("%s, a deny on the call of a function's Proxy leaves its name and length as they read", async (context) => {
		const [name, length] = await walk("f", ["own.f:call"], context, ["name", "length"]);
		expect(name.split(",")[1]).toBe(name.split(",")[0]);
		expect(length).toBe("2,2");
	});

	it.each(EVERYWHERE)("%s, the object holding a function's Proxy serializes under a deny on its call", async (context) => {
		const [json] = await walk("f", ["own.f:call"], context, ["parentJson"]);
		expect(JSON.parse(json)).toHaveProperty("o.s", "value");
	});

	it.each(EVERYWHERE)("%s, a member the host fixed on the node is described as it reads under a deny on the call", async (context) => {
		api = await loadHolders(config, ["own.p:call"]);
		Object.defineProperty(api.own.p, "fixed", { value: 7, writable: false, enumerable: true, configurable: false });
		expect(await inContext(api, context, () => api.user.walk("p", ["fixed"]))).toEqual(["7,7"]);
	});

	it.each(EVERYWHERE)("%s, a deny on the call of a plain object refuses no walk of it", async (context) => {
		const [listed, json, read] = await walk("o", ["own.o:call"], context, ["list", "json", "read"]);
		expect(listed.split(",")).toContain("s");
		expect(JSON.parse(json)).toMatchObject({ s: "value" });
		expect(read).toBe("value");
	});
});
