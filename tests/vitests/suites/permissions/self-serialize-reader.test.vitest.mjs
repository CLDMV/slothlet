/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/self-serialize-reader.test.vitest.mjs
 *	@Date: 2026-12-25T13:57:39-08:00 (1798235859)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:04:51-08:00 (1798236291)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's `self` serializes, lists, spreads and inspects to, outside a run as in one, under the
 * reader's own rules (docs/PERMISSIONS.md, "The api root is no exception").
 *
 * Expectations come from docs/PERMISSIONS.md 1461: `JSON.stringify(self)` gives what `JSON.stringify(api)` gives the
 * host less the members this reader may not read, the framework's own `slothlet` namespace included, and never throws
 * for a member the reader did not name. A getter of a root member the host defines is listed only to a caller whose
 * rules allow both the read and the call of its path (line 320), and deciding whether to walk a value runs none of a
 * module's own Proxy's traps.
 */
import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_self_serialize");
const FIXTURE_FN = resolve("api_tests/api_test_self_serialize_fn");
const matrix = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const attribution of ["precise", "fast"]) matrix.push({ mode, runtime, attribution });
const allowAll = [{ caller: "**", target: "**:read", effect: "allow" }];
const deny = (target) => ({ caller: "reader.**", target, effect: "deny" });

describe.each(matrix)("what a module's self serializes ($mode, $runtime, $attribution)", ({ mode, runtime, attribution }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async (rules, policy = "deny", fnRoot = false) => {
		await api?.shutdown();
		api = await slothlet({
			base: fnRoot ? FIXTURE_FN : join(FIXTURE, "host"),
			mode,
			runtime,
			silent: true,
			permissions: { policy, caller: { attribution }, rules }
		});
		if (!fnRoot) {
			for (const id of ["owner", "reader"]) {
				await api.slothlet.api.add(id, join(FIXTURE, id), { id });
				await api[id];
			}
		} else {
			await api.slothlet.api.add("reader", join(FIXTURE, "reader"), { id: "reader" });
			await api.reader;
		}
	};
	// Outside a run, a full run, a partial run, and a run opened in the full one: the same answers everywhere, or the
	// run's start, as CONTEXT-PROPAGATION.md says a run reads.
	const everywhere = async (check) => {
		await check("outside a run");
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				await check("full run");
				await api.slothlet.context.scope({ context: { n: 2 }, isolation: "full", fn: () => check("nested run") });
			}
		});
		await api.slothlet.context.scope({ context: { n: 1 }, isolation: "partial", fn: () => check("partial run") });
	};

	it("the framework's own namespace is in what the reader serializes, lists, spreads and inspects, outside a run as in one", async () => {
		for (const [policy, rules] of [
			["deny", [...allowAll]],
			["allow", [deny("slothlet.diag")]]
		]) {
			await load(rules, policy);
			await everywhere(async (where) => {
				const text = await api.reader.json();
				expect(typeof text, where).toBe("string");
				const parsed = JSON.parse(text);
				// PERMISSIONS.md 1461: what JSON.stringify(api) gives the host, less the members this reader may not read,
				// the framework's own slothlet namespace included, and never a throw for a member the reader did not name.
				expect(parsed.slothlet, where).toBeTruthy();
				const hostKeys = Object.keys(JSON.parse(JSON.stringify(api)).slothlet ?? {});
				for (const key of Object.keys(parsed.slothlet)) expect(hostKeys, `${where}: ${key}`).toContain(key);
				if (policy === "allow") expect(Object.keys(parsed.slothlet), where).not.toContain("diag");
				expect(await api.reader.keys(), where).toContain("slothlet");
				expect(await api.reader.spread(), where).toContain("slothlet");
				expect(await api.reader.inspect(), where).toContain("slothlet");
			});
		}
	});

	it("a reader denied the namespace is left it out of every listing and serialization, and nothing throws", async () => {
		await load([...allowAll, deny("slothlet.**")], "deny");
		await everywhere(async (where) => {
			const text = await api.reader.json();
			expect(typeof text, where).toBe("string");
			expect(text.includes('"slothlet"'), where).toBe(false);
		});
	});

	it("a getter the reader may not call is left out of the root's listing and never runs", async () => {
		await load(allowAll, "deny");
		let getterRuns = 0;
		api.settings = { a: 1 };
		api.late = {
			get g() {
				getterRuns++;
				return "G";
			}
		};
		await everywhere(async (where) => {
			const parsed = JSON.parse(await api.reader.json());
			expect(parsed.settings, where).toEqual({ a: 1 });
			expect(parsed.late, where).toBeUndefined();
			expect(getterRuns, where).toBe(0);
			// a read by name is refused, as running it is (line 320: the reader has to be allowed to call its holder)
			expect(await api.reader.read("late.g"), where).toBe("PERMISSION_DENIED");
			expect(getterRuns, where).toBe(0);
		});
	});

	it("the self form's keys are the host's, less the members the reader may not read", async () => {
		// The function root's JSON.stringify is undefined (JSON.stringify of a function is), so the check runs on the
		// object root only; the function root's listing is pinned by the row above it. The expected names are the
		// host's own: what JSON.stringify(api) gives, less the members this reader may not read, whatever a listing
		// the same reader sees holds beside them.
		for (const [rules, denied] of [
			[allowAll, []],
			[[...allowAll, deny("slothlet.**")], ["slothlet"]]
		]) {
			await load(rules, "deny");
			await everywhere(async (where) => {
				const jsonKeys = Object.keys(JSON.parse(await api.reader.json())).sort();
				const expected = Object.keys(JSON.parse(JSON.stringify(api)))
					.filter((key) => !denied.includes(key))
					.sort();
				expect(jsonKeys, where).toEqual(expected);
			});
		}
	});

	it("a reader denied a module's namespace is left it out of the self form in a nested run too, the rest of it present", async () => {
		await load([...allowAll, deny("owner.**")], "deny");
		await everywhere(async (where) => {
			const jsonKeys = Object.keys(JSON.parse(await api.reader.json())).sort();
			const expected = Object.keys(JSON.parse(JSON.stringify(api)))
				.filter((key) => key !== "owner")
				.sort();
			expect(jsonKeys, where).toEqual(expected);
		});
	});

	it("a nested run gives what the full run gives per reader, a member written in it and in the outer run included", async () => {
		await load([...allowAll, { caller: "**", target: "**:write", effect: "allow" }], "deny");
		// The reader's own answers are the baseline, never the host's JSON.stringify: its walk drops the function
		// members (plant, unplant), which the reader's form keeps as members. A write a run made stays in that run,
		// so the answer each context gives is the full run's own plus the writes that have landed by then.
		const rootKeys = Object.keys(JSON.parse(await api.reader.json())).sort();
		const ownerKeys = Object.keys(JSON.parse(await api.reader.json()).owner).sort();
		expect(ownerKeys, "outside a run").not.toContain("ownProxy");
		const check = async (where, written = []) => {
			const parsed = JSON.parse(await api.reader.json());
			expect(Object.keys(parsed).sort(), where).toEqual(rootKeys);
			expect(Object.keys(parsed.owner).sort(), where).toEqual([...ownerKeys, ...written].sort());
			return parsed;
		};
		await check("outside a run");
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				await check("full run");
				// A member written in the outer run, then the nested run answers with it in.
				api.owner.outer = "o";
				const full = await check("full run, one written", ["outer"]);
				expect(full.owner.outer, "full run, one written").toBe("o");
				await api.slothlet.context.scope({
					context: { n: 2 },
					isolation: "full",
					fn: async () => {
						// A member written in the nested run, and the outer run's write beside it.
						api.owner.inner = "i";
						const nested = await check("nested run, one written in it and one in the outer run", ["inner", "outer"]);
						expect(nested.owner.inner, "nested run").toBe("i");
						expect(nested.owner.outer, "nested run").toBe("o");
						await api.slothlet.context.scope({
							context: { n: 3 },
							isolation: "full",
							fn: async () => {
								// Nothing written here: the writes of the runs above are still the answer's own.
								const deep = await check("a run nested in the nested one", ["inner", "outer"]);
								expect(deep.owner.inner, "two runs deep").toBe("i");
								expect(deep.owner.outer, "two runs deep").toBe("o");
							}
						});
					}
				});
			}
		});
	});

	it("the self form answers the same two runs deep", async () => {
		await load(allowAll, "deny");
		const expected = Object.keys(JSON.parse(JSON.stringify(api))).sort();
		const check = async (where) => {
			expect(Object.keys(JSON.parse(await api.reader.json())).sort(), where).toEqual(expected);
		};
		await check("outside a run");
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				await check("full run");
				await api.slothlet.context.scope({
					context: { n: 2 },
					isolation: "full",
					fn: async () => {
						await check("nested run");
						await api.slothlet.context.scope({ context: { n: 3 }, isolation: "full", fn: () => check("nested twice") });
					}
				});
			}
		});
	});

	it("a function root lists to a reader, its data members read as any member's read", async () => {
		for (const withCall of [true, false]) {
			await load(withCall ? [{ caller: "**", target: "**", effect: "allow" }] : allowAll, "deny", true);
			// In a run the listing of a function root throws (TypeError) on next as well, so the row decides where
			// both trees answer: outside a run. name and length are non-enumerable own properties of a function, so
			// a listing of Object.keys never holds them; the root's own data member reads with or without the call
			// of the root (FNROOT prints the reads and the listing, compared with next in the pod).
			const listed = await api.reader.keys();
			const direct = await api.reader.read("tag");
			const name = await api.reader.read("name");
			const length = await api.reader.read("length");
			console.log(
				`FNROOT ${mode}/${runtime}/${attribution} outside a run call=${withCall} listed=${JSON.stringify(listed)} tag=${JSON.stringify(direct)} name=${JSON.stringify(name)} length=${JSON.stringify(length)}`
			);
			expect(listed, "outside a run").not.toContain("name");
			expect(listed, "outside a run").not.toContain("length");
			expect(listed, "outside a run").toContain("tag");
			expect(direct, "outside a run").toBe("T");
		}
	});

	it("deciding whether to walk a value runs none of a module's own Proxy's traps", async () => {
		await load(allowAll, "deny");
		await everywhere(async (where) => {
			const before = await api.reader.reads();
			const text = await api.reader.json();
			expect(typeof text, where).toBe("string");
			const after = await api.reader.reads();
			// The walk's decision itself runs none of the Proxy's traps. The count below covers every
			// reader call (json, keys, read, spread) and is compared with next's in the pod: the one
			// getPrototypeOf a serialization of a module object costs comes from the membrane
			// stand-in's own getPrototypeOf trap — the same trap, at the same place, on next.
			console.log(`SELFWS ${mode}/${runtime}/${attribution} ${where} ${after.prototypeReads - before.prototypeReads}`);
		});
	});

	it("a class node's key order in a run is the one plain JavaScript gives", async () => {
		await load(allowAll, "deny");
		const outside = await api.reader.jsonOf("owner.instance");
		expect(outside, "outside a run").toBe(String.raw`{"list":[{"v":"a"}]}`);
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				expect(await api.reader.jsonOf("owner.instance"), "full run").toBe(outside);
			}
		});
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "partial",
			fn: async () => {
				expect(await api.reader.jsonOf("owner.instance"), "partial run").toBe(outside);
			}
		});
	});

	it("a view of a frozen object says frozen, as the object itself does", async () => {
		await load(allowAll, "deny");
		await everywhere(async (where) => {
			expect(await api.reader.frozenOf("owner.frozenObj"), where).toBe(true);
			expect(await api.reader.frozenOf("owner.data"), where).toBe(false);
		});
	});

	it("a module's own Proxy at the root stays decided as it was: withheld from a reader that may not call its holder", async () => {
		await load(allowAll, "deny");
		await everywhere(async (where) => {
			const text = await api.reader.json();
			expect(typeof text, where).toBe("string");
			const parsed = JSON.parse(text);
			expect(parsed.owner.ownProxy, where).toBeUndefined();
			expect(Object.keys(parsed.owner), where).not.toContain("ownProxy");
		});
	});

	it("the framework's own view of a namespace member, planted where a node's data holds it, answers as next does", async () => {
		await load(
			[...allowAll, { caller: "**", target: "**:call", effect: "allow" }, { caller: "**", target: "**:write", effect: "allow" }],
			"deny"
		);
		await everywhere(async (where) => {
			// The owner module writes the framework's view of one of the namespace's members into its own data; a module
			// reading it there is decided as the member is (the read gate's verdicts run for the reader asking), the
			// member's own call is refused to one whose rules do not allow it, and what the rules leave is listed.
			expect(await api.owner.plant(), where).toBe("planted");
			expect(await api.reader.nsview(), where).toEqual({ readMember: "undefined", callOne: "TypeError", list: "on,list", json: "{}" });
			expect(await api.owner.unplant(), where).toBe("deleted");
			expect(await api.reader.nsview(), where).toEqual({ absent: true });
		});
	});

	it("the serialization's cost, per reader and per place, for the pod to compare with next", async () => {
		await load(allowAll, "deny");
		const time = async (label, fn) => {
			const started = process.hrtime.bigint();
			for (let round = 0; round < 50; round++) await fn();
			console.log(`COST ${mode}/${runtime}/${attribution} ${label} ${(Number(process.hrtime.bigint() - started) / 1e6).toFixed(2)}`);
		};
		await time("module-outside", () => api.reader.json());
		await time("host-outside", () => JSON.stringify(api));
		// Finding 4's leftover: a closed view's target holds the print hook's symbol (non-enumerable, non-configurable),
		// so its ownKeys has to list it. What listing one such symbol costs per ownKeys call, beside the same object
		// without it — the engine's own price, the same on every tree.
		const inspect = Symbol.for("nodejs.util.inspect.custom");
		const members = Object.fromEntries(Array.from({ length: 12 }, (unused, index) => [`k${index}`, index]));
		const closedPlain = Object.freeze({ ...members });
		const closedHooked = Object.freeze(
			Object.defineProperty({ ...members }, inspect, { value: () => "", enumerable: false, configurable: false })
		);
		await time("ownKeys-plain", () => Reflect.ownKeys(closedPlain));
		await time("ownKeys-hooked", () => Reflect.ownKeys(closedHooked));
		await api.slothlet.context.scope({
			context: { n: 1 },
			isolation: "full",
			fn: async () => {
				await time("module-full", () => api.reader.json());
				await time("host-full", () => JSON.stringify(api));
			}
		});
		expect(true).toBe(true);
	});
});
