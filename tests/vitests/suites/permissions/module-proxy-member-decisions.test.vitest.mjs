/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-member-decisions.test.vitest.mjs
 *	@Date: 2026-12-27T12:25:09-08:00 (1798403109)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:52-08:00 (1798825552)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module may read of another module's members: a member its own Proxy answers is decided as the
 * same member of a plain object is, and the Proxy's traps run for no reader the rules refuse (docs/PERMISSIONS.md,
 * "Read-Level Gating"); every decision the audit reports is made (docs/PERMISSIONS.md, "Audit Events").
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_proxy_member");
const matrix = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) matrix.push({ mode, runtime });
const deny = (target) => ({ caller: "rd.**", target, effect: "deny" });
const allow = (target) => ({ caller: "rd.**", target, effect: "allow" });
const callRd = { caller: "**", target: "rd.**", effect: "allow" };
const REFUSED = "PERMISSION_DENIED";

describe.each(matrix)("a module's reads of another module's members ($mode, $runtime)", ({ mode, runtime }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async (rules, { policy = "allow", ...more } = {}) => {
		await api?.shutdown();
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: { policy, rules, ...more } });
		await api.owner.v;
		await api.rd.read;
		await api.owner.trapLog();
	};

	it("a module denied the Proxy's member has none of its traps run", async () => {
		for (const target of ["owner.px.**", "owner.**"]) {
			await load([deny(target)]);
			for (const member of ["secret", "boom", "nope"]) expect(await api.rd.read(`owner.px.${member}`), `${target} ${member}`).toBe(REFUSED);
			expect(await api.owner.trapLog(), target).toEqual([]);
		}
	});

	it("a module denied one member of the Proxy is refused its value, as under a plain object", async () => {
		await load([deny("owner.px.secret")]);
		expect(await api.rd.read("owner.px.secret")).toBe(REFUSED);
		// Only what the Proxy answers tells a function, which is handed out, from a value, which is refused.
		expect(await api.owner.trapLog()).toEqual(["secret"]);
		expect(await api.rd.read("owner.px.open")).toBe("PO");
	});

	it("a member the Proxy does not hold reads undefined where the node may be read", async () => {
		await load([callRd, allow("owner.px")], { policy: "deny" });
		expect(await api.rd.read("owner.px.nope")).toBeUndefined();
	});

	it("what the rules leave beneath a Proxy member is read as it is under a plain object", async () => {
		const cases = [
			["a deny on the object with one member allowed", (at) => [deny(`${at}.nested.**`), allow(`${at}.nested.open`)], {}],
			["a deny policy with the object and one member allowed", (at) => [callRd, allow(at), allow(`${at}.nested.open`)], { policy: "deny" }]
		];
		for (const [name, rules, options] of cases) {
			for (const at of ["owner.px", "owner.plain"]) {
				await load(rules(at), options);
				expect(await api.rd.read(`${at}.nested.open`), `${name}: ${at}`).toBe("NO");
				expect(await api.rd.read(`${at}.nested.hid`), `${name}: ${at}`).toBe(REFUSED);
				expect(await api.rd.json(`${at}.nested`), `${name}: ${at}`).toBe('{"open":"NO"}');
			}
		}
		for (const at of ["owner.px", "owner.plain"]) {
			await load([deny(`${at}.fn:read`)]);
			expect(await api.rd.call(`${at}.fn`), at).toBe("F");
		}
	});

	it("a module of which the reader may read a part stays in the self form, holding that part", async () => {
		for (const target of ["owner.**", "owner"]) {
			await load([deny(target), allow("owner.v")]);
			expect(JSON.parse(await api.rd.json("owner")).v, target).toBe("V");
			expect(JSON.parse(await api.rd.selfForm()).owner?.v, target).toBe("V");
		}
	});

	it("every allowed read is reported under a verbose audit, and a read of a module's own file always", async () => {
		const seen = [];
		const listen = () => {
			for (const event of ["permission:default", "permission:allowed", "permission:self-bypass"])
				api.slothlet.lifecycle.on(event, (data) => seen.push(`${event} ${data.target.join(".")}`));
		};
		await load([], { audit: "verbose" });
		listen();
		for (const [read, expected] of [
			[() => api.rd.read("owner.v"), "permission:default owner.v"],
			[() => api.rd.read("owner.list.0"), "permission:default owner.list.0"],
			[() => api.rd.json("owner.list"), "permission:default owner.list.1"],
			[() => api.owner.own(), "permission:self-bypass owner.v"],
			[() => api.owner.ownElement(), "permission:self-bypass owner.list.0"]
		]) {
			seen.length = 0;
			await read();
			expect(seen).toContain(expected);
		}
		await load([allow("owner.v")], { audit: "verbose" });
		listen();
		seen.length = 0;
		await api.rd.read("owner.v");
		expect(seen).toContain("permission:allowed owner.v");
		await load([]);
		listen();
		for (const [read, expected] of [
			[() => api.owner.own(), "permission:self-bypass owner.v"],
			[() => api.owner.ownElement(), "permission:self-bypass owner.list.0"]
		]) {
			seen.length = 0;
			await read();
			expect(seen).toContain(expected);
		}
	});

	it("a read of a Proxy member sends one event, naming the member", async () => {
		const seen = [];
		const events = async (rules, read) => {
			await load(rules, { audit: "verbose" });
			for (const event of ["permission:default", "permission:allowed", "permission:self-bypass", "permission:denied"])
				api.slothlet.lifecycle.on(event, (data) => seen.push(`${event} ${data.target.join(".")}`));
			seen.length = 0;
			const answer = await read();
			return { answer, seen: seen.splice(0) };
		};
		const member = () => api.rd.read("owner.px.open");
		expect(await events([], member)).toEqual({ answer: "PO", seen: ["permission:default owner.px.open"] });
		expect(await events([allow("owner.px.open")], member)).toEqual({ answer: "PO", seen: ["permission:allowed owner.px.open"] });
		expect(await events([deny("owner.px")], member)).toEqual({ answer: "PO", seen: ["permission:default owner.px.open"] });
		expect(await events([deny("owner.px.**")], member)).toEqual({ answer: REFUSED, seen: ["permission:denied owner.px.open"] });
		expect(await events([], () => api.owner.ownProxy())).toEqual({ answer: "PO", seen: ["permission:self-bypass owner.px.open"] });
	});

	it("a call deny on the exact path of a Proxy refuses calling it and no read of its members", async () => {
		await load([deny("owner.callable:call")]);
		expect(await api.rd.read("owner.callable.member")).toBe("CM");
		expect(await api.rd.call("owner.callable")).toBe(REFUSED);
		await load([deny("owner.px:call")]);
		expect(await api.rd.read("owner.px.open")).toBe("PO");
	});

	it("an element read while allowed is decided again after a rule or the gating changes", async () => {
		await load([]);
		expect(await api.rd.read("owner.list.0")).toBe("L0");
		await api.slothlet.permissions.rules.add(deny("owner.list.**"));
		expect(await api.rd.read("owner.list.0")).toBe(REFUSED);
		await api.slothlet.permissions.control.gating.read(false);
		expect(await api.rd.read("owner.list.0")).toBe("L0");
		await api.slothlet.permissions.control.gating.read(true);
		expect(await api.rd.read("owner.list.0")).toBe(REFUSED);
	});
});

const NESTED = resolve("api_tests/api_test_copy_namespaces");

describe.each(matrix)("what a copy keeps of a namespace under a deny ($mode, $runtime)", ({ mode, runtime }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async (targets) => {
		api = await slothlet({ base: NESTED, mode, runtime, silent: true, permissions: { policy: "allow", rules: targets.map(deny) } });
		await api.grp.other.open;
		await api.grp.sub.one();
	};

	it("a folder inside a folder stays listed, empty of data, in the self form and in its parent's JSON", async () => {
		await load(["grp.sub", "grp.sub.**"]);
		expect(await api.rd.keys("grp")).toContain("sub");
		expect(JSON.parse(await api.rd.selfForm()).grp.sub).toEqual({});
		expect(JSON.parse(await api.rd.json("grp")).sub).toEqual({});
	});

	it("a data object inside a file is still left out when nothing of it may be read", async () => {
		await load(["grp.other.cfg", "grp.other.cfg.**"]);
		expect(JSON.parse(await api.rd.selfForm()).grp.other).toEqual({ open: "O" });
		expect(JSON.parse(await api.rd.json("grp.other"))).toEqual({ open: "O" });
	});
});

describe.each(matrix)("a Proxy's members answered as a plain object's are ($mode, $runtime)", ({ mode, runtime }) => {
	let api = null;
	afterEach(async () => {
		await api?.shutdown();
		api = null;
	});
	const load = async (rules, { policy = "allow" } = {}) => {
		await api?.shutdown();
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: { policy, rules } });
		await api.owner.v;
		await api.rd.read;
	};
	const run = (fn) => api.slothlet.context.run({ t: 1 }, fn);
	const places = {
		"outside a run": (fn) => fn(),
		"in a run": run,
		"in a run in a run": (fn) => run(() => api.slothlet.context.run({ t: 2 }, fn)),
		"in a partial scope": (fn) => api.slothlet.context.scope({ context: { t: 1 }, isolation: "partial", fn })
	};
	/** The answer of one `rd` read, the same in every place. */
	const everywhere = async (expected, label, name, path) => {
		for (const [place, within] of Object.entries(places)) {
			expect(await within(() => api.rd[name](path)), `${label}: ${name} ${path} ${place}`).toEqual(expected);
		}
	};
	const ALL = "secret,open,fn,nested";
	const NESTED_JSON = '{"open":"NO","hid":"NH"}';
	const FULL_JSON = `{"secret":"PS","open":"PO","nested":${NESTED_JSON}}`;
	const WITHOUT_NESTED = '{"secret":"PS","open":"PO"}';
	const TWINS = ["owner.plain", "owner.px", "owner.fnm"];

	it("a deny on a function member hands the function out and refuses its call", async () => {
		for (const at of TWINS) {
			await load([deny(`${at}.fn`)]);
			await everywhere("function", "fn", "kind", `${at}.fn`);
			await everywhere(REFUSED, "fn", "call", `${at}.fn`);
			for (const name of ["keys", "spread", "described"]) await everywhere(ALL, "fn", name, at);
			if (at !== "owner.fnm") await everywhere(FULL_JSON, "fn", "json", at);
		}
	});

	it("a deny on an object member hands the object out and leaves it out of every listing", async () => {
		for (const at of TWINS) {
			await load([deny(`${at}.nested`)]);
			await everywhere("object", "nested", "kind", `${at}.nested`);
			await everywhere(REFUSED, "nested", "read", `${at}.nested.open`);
			for (const name of ["keys", "spread"]) await everywhere("secret,open,fn", "nested", name, at);
			// A description names the member, as the object is handed out.
			await everywhere(ALL, "nested", "described", at);
			if (at !== "owner.fnm") await everywhere(WITHOUT_NESTED, "nested", "json", at);
			await load([deny(`${at}.nested.**`)]);
			for (const name of ["keys", "spread"]) await everywhere("secret,open,fn", "nested.**", name, at);
			if (at !== "owner.fnm") await everywhere(WITHOUT_NESTED, "nested.**", "json", at);
		}
	});

	it("a call deny on a value member refuses nothing of the value", async () => {
		for (const at of TWINS) {
			await load([deny(`${at}.secret:call`)]);
			await everywhere("PS", "secret:call", "read", `${at}.secret`);
			for (const name of ["keys", "spread", "described"]) await everywhere(ALL, "secret:call", name, at);
			if (at !== "owner.fnm") await everywhere(FULL_JSON, "secret:call", "json", at);
		}
	});

	it("JSON holds no value of a Proxy whose traps the module may not have run", async () => {
		const callRead = (target) => [callRd, allow(target)];
		for (const [rules, options] of [
			[[deny("owner.px.**:call")], {}],
			[callRead("owner.px.**:read"), { policy: "deny" }],
			[callRead("owner.px.secret:read"), { policy: "deny" }]
		]) {
			await load(rules, options);
			const label = rules.at(-1).target;
			await everywhere(REFUSED, label, "read", "owner.px.secret");
			await everywhere("{}", label, "json", "owner.px");
		}
		await load(callRead("owner.px.secret:read"), { policy: "deny" });
		for (const [place, within] of Object.entries(places)) {
			expect((await within(() => api.rd.keys("owner"))).split(","), place).not.toContain("px");
		}
		await load([deny("owner.holder.in.**:call")]);
		await everywhere('{"a":1}', "holder", "json", "owner.holder");
	});

	it("a Proxy under an exact deny stays in the JSON of the object holding it", async () => {
		await load([deny("owner.holder.in")]);
		await everywhere("HS", "holder.in", "read", "owner.holder.in.secret");
		await everywhere('{"a":1,"in":{"secret":"HS","open":"HO"}}', "holder.in", "json", "owner.holder");
	});

	it("what is allowed beneath a deny is in the JSON in a run in a run too", async () => {
		for (const at of ["owner.plain", "owner.px"]) {
			await load([deny(`${at}.**`), allow(`${at}.nested.open`)]);
			await everywhere('{"nested":{"open":"NO"}}', at, "json", at);
		}
	});

	it("a deny on one level leaves what lies deeper, and no value it names", async () => {
		for (const at of ["owner.plain", "owner.px"]) {
			await load([deny(`${at}.*`)]);
			await everywhere(REFUSED, at, "read", `${at}.secret`);
			await everywhere("NO", at, "read", `${at}.nested.open`);
			await everywhere(`{"nested":${NESTED_JSON}}`, at, "json", at);
		}
	});

	it("a deny on everything of a Proxy names its functions alone", async () => {
		await load([deny("owner.plain.**")]);
		await everywhere("fn", "plain.**", "keys", "owner.plain");
		// Outside a run and in a partial scope: a run's view of a Proxy node is refused its listing as the node is
		// refused to be called.
		await load([deny("owner.px.**")]);
		for (const place of ["outside a run", "in a partial scope"]) {
			expect(await places[place](() => api.rd.keys("owner.px")), place).toBe("fn");
		}
	});

	it("an object member of a Proxy stays an object under a read deny on everything", async () => {
		await load([deny("owner.px.**:read")]);
		await everywhere("object", "px.**:read", "kind", "owner.px.nested");
	});

	it("a Proxy over an array is read as an array, with no call asked", async () => {
		await load([deny("owner.listProxy.**:call")]);
		await everywhere("A", "listProxy", "read", "owner.listProxy.0");
		await everywhere('["A","B"]', "listProxy", "json", "owner.listProxy");
	});

	it("a module with a refused array keeps the rest of itself in the self form", async () => {
		for (const [rules, kept] of [
			[[deny("owner.**")], undefined],
			[[deny("owner.**"), allow("owner.v")], "V"],
			[[deny("owner.list.**")], "V"]
		]) {
			await load(rules);
			for (const [place, within] of Object.entries(places)) {
				const owner = JSON.parse(await within(() => api.rd.selfForm())).owner;
				expect(owner, `${rules[0].target} self ${place}`).toBeDefined();
				expect(owner.v, `${rules[0].target} self ${place}`).toBe(kept);
				expect(JSON.parse(await within(() => api.rd.json("owner"))).v, `${rules[0].target} owner ${place}`).toBe(kept);
			}
		}
	});

	it("JSON in a run keeps the value's own order, whatever was read first", async () => {
		await load([]);
		await api.rd.read("owner.instance.nested.open");
		await api.rd.read("owner.got.secret");
		await everywhere('{"secret":"PS","open":"PO","nested":{"open":"NO"}}', "instance", "json", "owner.instance");
		await everywhere('{"pub":1,"secret":2}', "got", "json", "owner.got");
	});
});
