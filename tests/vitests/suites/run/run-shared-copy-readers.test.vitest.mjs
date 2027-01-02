/**
 * @fileoverview What a run hands several readers of one object answers each reader by its own rules, and a description
 * leaves what the run reads later as it was.
 *
 * @description
 * A run holds one copy of a built-in for all its readers. The members exported beside the built-in are on it, and a
 * reader the rules deny one is refused it whoever read the copy first, while one they allow reads it. A reader that
 * describes or lists a node before the instance changes it still reads the node as of the run's start afterwards.
 * @module tests/vitests/suites/run/run-shared-copy-readers
 */

import { describe, it, expect, afterEach } from "vitest";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { inContext } from "../../setup/getter-data-twin.mjs";
import { loadHolders } from "../../setup/proxy-holder-walk.mjs";

const REFUSED = "PERMISSION_DENIED";
const RUNS = ["inside a full run", "inside a nested full run"];
const ALLOWED = { entry: "value", below: "beside", word: "w", keys: "extra,word", described: "w" };
const DENIED = { entry: "value", below: REFUSED, word: REFUSED, keys: "", described: "none" };

describe.each(getMatrixConfigs({}))("readers of a run's shared copy > Config: $name", ({ config }) => {
	let api;
	afterEach(async () => {
		await api?.shutdown();
		api = undefined;
	});

	describe.each([
		["no write grant", []],
		["a write grant", ["bi.**:write"]]
	])("%s", (_label, granted) => {
		it.each(["outside a run", "inside a full run"])("%s, each reader is answered by its own rules, whoever came first", async (context) => {
			for (const order of [
				["user", "other", "user"],
				["other", "user", "other"]
			]) {
				api = await loadHolders(config, ["bi.extra:read", "bi.extra.**:read", "bi.word:read"], granted);
				const answers = await inContext(api, context, () => order.map((name) => api[name].builtin()));
				expect(answers).toEqual(order.map((name) => (name === "user" ? DENIED : ALLOWED)));
				await api.shutdown();
			}
		});
	});

	it("inside a full run, a member the run deleted from the copy stays deleted for every reader", async () => {
		api = await loadHolders(config, [], ["bi.**:write"]);
		const answers = await inContext(api, "inside a full run", () => [
			api.user.builtin(),
			api.user.dropWord(),
			api.user.builtin(),
			api.other.builtin()
		]);
		const without = { ...ALLOWED, word: undefined, keys: "extra", described: "none" };
		expect(answers).toEqual([ALLOWED, true, without, without]);
		expect(api.other.builtin().word).toBe("w");
	});

	it.each(RUNS)("%s, a read after a description answers the start of the run", async (context) => {
		api = await loadHolders(config);
		let release;
		const asked = new Promise((resolve) => (release = resolve));
		let settle;
		const done = new Promise((resolve) => (settle = resolve));
		const change = asked.then(() => api.st.bump()).then(settle, settle);
		const answer = await inContext(api, context, () =>
			api.user.describeThenRead(() => {
				release();
				return done;
			})
		);
		await change;
		expect(answer).toEqual({ described: "function", listed: "bump,count", count: 1, below: 1 });
		expect(api.st.count).toBe(2);
	});

	it.each(RUNS)("%s, a change the run makes after a description is the run's own", async (context) => {
		api = await loadHolders(config, [], ["st.**:write"]);
		expect(await inContext(api, context, () => api.user.describeThenChange())).toEqual({ written: 5, count: 5, below: 1 });
		expect(api.st.count).toBe(1);
	});
});
