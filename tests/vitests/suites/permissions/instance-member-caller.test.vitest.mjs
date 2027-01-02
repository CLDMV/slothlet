/**
 * @fileoverview Who a method of an exported class instance calls as. Every gated call is attributed to the module whose
 * code initiated it, and the methods of a class instance to the module that created it (docs/PERMISSIONS.md, "Caller
 * Identity & Fail-Closed Enforcement"), so a rule for the caller the instance stands at covers what its methods do, and
 * a module calling one of them gains nothing it is refused itself. The members being nodes with paths of their own
 * (#1437) changes who may read and call them, not who their code is.
 * @module tests/vitests/suites/permissions/instance-member-caller
 */
import { afterEach, describe, expect, it } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_caller");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const deny = (caller) => ({ caller, target: "target", effect: "deny" });

/** The members asked, each with the path its code is named by. */
const MEMBERS = [
	{ member: "store.ask", as: "store" },
	{ member: "store.later", as: "store" },
	{ member: "store.reaction", as: "store" },
	{ member: "store.box.ask", as: "store" },
	{ member: "beside.ask", as: "beside" },
	{ member: "beside.one.ask", as: "beside" },
	{ member: "beside.one.later", as: "beside" },
	{ member: "beside.one.box.ask", as: "beside" },
	{ member: "map.one.ask", as: "map", outsideOnly: true },
	{ member: "map.one.later", as: "map", outsideOnly: true }
];
const CALLS = MEMBERS.flatMap((row) =>
	["the host", "a module"].flatMap((who) => ["outside a run", "in a full run"].map((where) => ({ ...row, who, where })))
).filter((row) => !(row.outsideOnly && row.where !== "outside a run"));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Call a member and answer what it returns, or the code of the refusal.
 * @param {{mode: string, runtime: string}} config - The mode and the runtime.
 * @param {Array<object>} rules - The rules.
 * @param {{member: string, who: string, where: string}} call - The member, who calls it and where.
 * @returns {Promise<string>} The answer.
 */
async function answer(config, rules, { member, who, where }) {
	const api = await slothlet({ base: BASE, ...config, silent: true, permissions: { mode: "on", policy: "allow", rules } });
	instances.push(api);
	const path = member.split(".");
	const ask = async () => {
		if (who === "a module") return api.user(path);
		let holder = api;
		for (const key of path.slice(0, -1)) holder = await holder[key];
		return holder[path.at(-1)]();
	};
	const run = async () => {
		try {
			return await ask();
		} catch (error) {
			return error.code;
		}
	};
	// The first call of a lazy folder loads it; the second runs the member itself.
	const both = async () => {
		await run();
		return run();
	};
	return where === "outside a run" ? both() : api.slothlet.context.scope({ context: {}, isolation: "full", fn: both });
}

describe.each(CONFIGS)("a method of an exported instance calling another leaf, $mode/$runtime", (config) => {
	it.each(CALLS)("$member called by $who $where is named $as", async (call) => {
		expect(await answer(config, [], call)).toBe(call.as);
	});

	it.each(CALLS)("$member called by $who $where is refused by a deny of $as", async (call) => {
		expect(await answer(config, [deny(call.as)], call)).toBe("PERMISSION_DENIED");
	});

	it.each(CALLS.filter((call) => call.who === "a module"))(
		"$member called by a module $where is refused what the module is",
		async (call) => {
			expect(await answer(config, [deny("user.**"), deny("user")], call)).toBe("PERMISSION_DENIED");
		}
	);

	// What a getter answers is called at its own path by a module, and is the instance's code when the host calls it.
	it("names a function of a getter's answer by its own path for a module and by the instance for the host", async () => {
		const at = { member: "store.got.ask", where: "outside a run" };
		expect(await answer(config, [], { ...at, who: "a module" })).toBe("store.got.ask");
		expect(await answer(config, [deny("store.got.ask")], { ...at, who: "a module" })).toBe("PERMISSION_DENIED");
		expect(await answer(config, [], { ...at, who: "the host" })).toBe("store");
		expect(await answer(config, [deny("store")], { ...at, who: "the host" })).toBe("PERMISSION_DENIED");
	});

	// The instance's class holds the text of both functions, so the text alone does not say which member the code is. A rule
	// for the caller has to name the instance's member, whichever call of the run it is and whatever was used before.
	it.each(
		["shared.one.box.ask", "shared.one.box.within", "shared.one.box.later"].flatMap((member) =>
			["outside a run", "in a full run"].flatMap((where) => [false, true].map((used) => ({ member, where, used })))
		)
	)("names $member by its own path on every call $where, used before: $used", async ({ member, where, used }) => {
		const calls = async (rules) => {
			const api = await slothlet({ base: BASE, ...config, silent: true, permissions: { mode: "on", policy: "allow", rules } });
			instances.push(api);
			if (used) await api.user(["shared", "one", "ask"]);
			const twice = async () => {
				const answers = [];
				for (let i = 0; i < 2; i++) answers.push(await api.user(member.split(".")).catch((error) => error.code));
				return answers;
			};
			return where === "outside a run" ? twice() : api.slothlet.context.scope({ context: {}, isolation: "full", fn: twice });
		};
		expect(await calls([])).toEqual([member, member]);
		expect(await calls([deny(member)])).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});
});
