/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-inspect-shown.test.vitest.mjs
 *	@Date: 2026-12-13T19:20:00-08:00 (1797218400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:44-08:00 (1798825664)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value printed for a reader shows only what its rules let it read (#1400 #1401), and a hook of the
 * value's own runs with the receiver plain JS gives it.
 *
 * @description
 * `util.inspect` of a node answered the value's own print for every reader: a module class whose tag is a getter had
 * that getter run to route the print, and its members printed as the value holds them whatever the reader's rules
 * refuse; a built-in refused whole printed its WebIDL methods; a hook of a plain object's own read its members off a
 * receiver that does not hold them. Expected: a value of the engine's own prints as plain JS prints it for a reader
 * that may read it, and as the members the reader's rules let it read for one that may not — the class's tag getter
 * and member getters unrun for a refused reader; a hook of the value's own reads `this` as a method called on the
 * node does, in every permission mode, eager and lazy, async and live.
 * @module tests/vitests/suites/unified-wrapper/module-inspect-shown
 */

import util from "node:util";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_inspect_hook");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const permMatrix = ["off", "on", "disabled"].flatMap((permissions) =>
	["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ permissions, mode, runtime })))
);

const NO_RULES = { mode: "on", policy: "allow" };
const denyOn = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target, effect: "deny" }] });
const RULES_TCLS = denyOn("v.box.tcls");
const RULES_TCLS_SECRET = denyOn("v.box.tcls.secret");
const RULES_TCLS_CALL = denyOn("v.box.tcls:call");
const RULES_URL = denyOn("v.site.url");
const RULES_URL_HREF = denyOn("v.site.url.href");
const RULES_HEADERS = denyOn("v.site.headers");

/** The plain values the api's nodes front, loaded from the fixture files: what plain JS prints for each. */
const twins = {};

beforeAll(async () => {
	const [site, box, vals] = await Promise.all([
		import(resolve(FIXTURE, "v", "site.mjs")),
		import(resolve(FIXTURE, "v", "box.mjs")),
		import(resolve(FIXTURE, "v", "vals.mjs"))
	]);
	twins.url = site.url;
	twins.headers = site.headers;
	twins.tcls = box.tcls;
	twins.hooked = vals.hooked;
	twins.hookedFn = vals.hookedFn;
	twins.hookedArr = vals.hookedArr;
});

/** What the members walk shows for the URL with the member named `refused` left out: the state as data on a form of
 * the class — an object of the class's shape whose print answers its own hook, as the walk's members object does —
 * each value read off the real URL, `href` and the class's machinery left out. */
const urlWithoutHref = () => {
	const proto = Object.getPrototypeOf(twins.url);
	const form = Object.create(proto);
	const shown = Object.create(form);
	Object.defineProperty(form, util.inspect.custom, { __proto__: null, value: () => shown, configurable: true });
	// The engine's print reads `href`, `protocol`, `auth` and `path` to tell a URL from other objects, with no brand
	// check on some Node versions, so the accessor left out answers nothing here, and `auth` and `path` answer something.
	for (const [key, value] of [
		["href", undefined],
		["auth", null],
		["path", null]
	])
		Object.defineProperty(form, key, { __proto__: null, value, writable: true, configurable: true });
	for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
		if (key === "href" || key === "constructor") continue;
		if (!descriptor.enumerable || !("get" in descriptor)) continue;
		Object.defineProperty(shown, key, { __proto__: null, value: twins.url[key], writable: true, enumerable: true, configurable: true });
	}
	return shown;
};

const apiFor = async ({ permissions, mode, runtime }) =>
	slothlet({
		base: FIXTURE,
		mode,
		runtime,
		silent: true,
		...(permissions === "off" ? {} : permissions === "on" ? { permissions: NO_RULES } : { permissions: { mode: "disabled" } })
	});

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
	globalThis.__moduleInspectTagRan = undefined;
	globalThis.__moduleInspectTagGetterRan = undefined;
});

/** The tag getter and the member getter of the fixture's class count their runs, so a refused reader's print is
 * shown to run neither. */
const tagRuns = () => globalThis.__moduleInspectTagRan ?? 0;
const getterRuns = () => globalThis.__moduleInspectTagGetterRan ?? 0;

describe.each(permMatrix)(
	"a value printed for a reader shows what its rules let it read ($permissions, $mode, $runtime)",
	({ permissions, mode, runtime }) => {
		it("a hook of a plain object's own reads its members off the node, as a method called on it does (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("vals.hooked")).toBe(util.inspect(twins.hooked));
		});

		it("a hook of a function's own reads its members off the node (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("vals.hookedFn")).toBe(util.inspect(twins.hookedFn));
		});

		it("a hook of an array's own reads its members off the node (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("vals.hookedArr")).toBe(util.inspect(twins.hookedArr));
		});

		it("a hook of a class instance's own answers what plain JS prints (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("vals.own")).toBe("OWN-HOOK-TEXT");
		});

		it("a class whose hook reads a private field answers what plain JS prints (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("site.hidden")).toBe("hidden s");
		});

		it("a URL prints the full string plain JS prints, lazy and eager alike (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("site.url")).toBe(util.inspect(twins.url));
		});

		it("a Headers object prints the full string plain JS prints, lazy and eager alike (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			expect(await api.guest.probe("site.headers")).toBe(util.inspect(twins.headers));
		});

		it("a class whose tag is a getter prints its members, the tag getter unrun (#1400)", async () => {
			api = await apiFor({ permissions, mode, runtime });
			// The twin's own print runs the tag getter to name the class, so the counters' base is taken after it: the
			// assertion is that the node's print runs neither getter past that base.
			const expected = util.inspect(twins.tcls);
			const tagsBefore = tagRuns();
			const gettersBefore = getterRuns();
			expect(await api.guest.probe("box.tcls")).toBe(expected);
			expect(tagRuns()).toBe(tagsBefore);
			expect(getterRuns()).toBe(gettersBefore);
		});
	}
);

describe.each(matrix)(
	"a reader refused the node or a member of it is shown the members its rules let it read ($mode, $runtime)",
	({ mode, runtime }) => {
		it("a reader refused the node is shown the class with none of its members, and runs no getter of its own (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_TCLS });
			const shown = await api.guest.probe("box.tcls");
			expect(shown).toBe("TC {}");
			expect(tagRuns()).toBe(0);
			expect(getterRuns()).toBe(0);
		});

		it("a reader refused a member is shown the members but that one (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_TCLS_SECRET });
			const shown = await api.guest.probe("box.tcls");
			expect(shown).toBe("TC { pub: 1, g: [Getter] }");
			expect(tagRuns()).toBe(0);
			expect(getterRuns()).toBe(0);
		});

		it("a reader refused the node's calls is not run by its accessors (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_TCLS_CALL });
			const shown = await api.guest.probe("box.tcls");
			expect(shown).toBe("TC { pub: 1, secret: 'SECRET-TC', g: [Getter] }");
			expect(getterRuns()).toBe(0);
			const read = await api.guest.probeShown("box.tcls", '{"getters":true}');
			expect(read).not.toContain("G-SECRET");
			expect(getterRuns()).toBe(0);
		});

		it("a reader refused the getter's call is shown the members but not the accessor", async () => {
			// PERMISSIONS.md, "Code a caller hands to a leaf runs as the caller": a getter is listed only to a caller whose rules allow both the read and the call of
			// its path — the node's calls and the getter's own path alike leave the accessor out, and the listing
			// runs nothing of it.
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "guest.**", target: "v.box.tcls:call", effect: "deny" },
						{ caller: "guest.**", target: "v.box.tcls.g:call", effect: "deny" }
					]
				}
			});
			const shown = await api.guest.probe("box.tcls");
			expect(shown).toBe("TC { pub: 1, secret: 'SECRET-TC' }");
			expect(getterRuns()).toBe(0);
		});

		it("a reader refused a URL is shown the class with none of its state, never its methods (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_URL });
			expect(await api.guest.probe("site.url")).toBe("URL {}");
		});

		it("a reader refused a member of a URL is shown the state but that member (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_URL_HREF });
			expect(await api.guest.probe("site.url")).toBe(util.inspect(urlWithoutHref()));
		});

		it("a reader refused a Headers object is shown the class with none of its entries, never its methods (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_HEADERS });
			expect(await api.guest.probe("site.headers")).toBe("Headers {}");
		});

		it("a reader refused a member sees none of it through the class's own tag either (#1400)", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: RULES_TCLS_SECRET });
			const shown = await api.guest.probeShown("box.tcls", '{"showHidden":true}');
			expect(shown).not.toContain("SECRET-TC");
			expect(tagRuns()).toBe(0);
		});
	}
);

describe.each(matrix)("the print through the console's formats and the host's ask ($mode, $runtime)", ({ mode, runtime }) => {
	it("console.log's %o of a plain object with a hook shows the hook's text (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		expect(await api.guest.probeFmt("vals.hooked")).toContain("H SECRET-HOOK");
	});

	it("the host's ask of a plain object with a hook shows the hook's text (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		await api.v;
		expect(String(util.inspect(api.v.vals.hooked))).toBe(util.inspect(twins.hooked));
	});

	it("the host's ask of an array with a hook shows the hook's text (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		await api.v;
		expect(String(util.inspect(api.v.vals.hookedArr))).toBe(util.inspect(twins.hookedArr));
	});

	it("the host's ask of a class whose hook reads a private field shows the hook's text (#1400)", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: NO_RULES });
		await api.v;
		expect(String(util.inspect(api.v.site.hidden))).toBe("hidden s");
	});
});
