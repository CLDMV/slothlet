/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-proxy-mount-switch.test.vitest.mjs
 *	@Date: 2026-12-19T20:22:11-08:00 (1797740531)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:07:27-08:00 (1797743247)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A mount on a member a module's own Proxy answers, once removed after a reload, hands the member back to the
 * Proxy, which answers it as it does now.
 *
 * @description
 * `pm` is a self-named default that is a module's own Proxy whose `get` trap answers `o` as whichever of two objects a
 * shared switch names (`lib/answer.mjs`), `{ deep: { x: "one" } }` first. A folder is mounted under `o` (at `pm.o`, its
 * file landing at `pm.o.extra`, or at `pm.o.extra` itself), the api is reloaded (`api.slothlet.api.reload()` or
 * `api.slothlet.reload()`), the switch turns to `{ deep: { x: "two" } }`, and the mount is removed by its id or by its path.
 * `api.pm.o.deep.x`, and the same read made by a module, then answer what a plain-JS read of the Proxy answers: "two".
 * Eager and lazy; async and live; hooks on and off.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { answer, answerWith } from "../../../../api_tests/api_test_module_proxy_mount/lib/answer.mjs";

const FIXTURE = resolve("api_tests/api_test_module_proxy_mount");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [true, false].map((hooks) => ({ mode, runtime, hooks })))
);

const RELOADS = {
	"api.slothlet.api.reload()": (api) => api.slothlet.api.reload(),
	"api.slothlet.reload()": (api) => api.slothlet.reload()
};

let api = null;
afterEach(async () => {
	await api?.shutdown().catch(() => {});
	api = null;
	answerWith("one");
});

describe("the plain-JS twin", () => {
	it("answers the object the switch names now", () => {
		const twin = new Proxy(
			{ o: { deep: { x: "target" } } },
			{ get: (target, key, receiver) => (key === "o" ? answer() : Reflect.get(target, key, receiver)) }
		);
		expect(twin.o.deep.x).toBe("one");
		answerWith("two");
		expect(twin.o.deep.x).toBe("two");
	});
});

describe.each(CONFIGS)("a mount on a member a module's own Proxy answers ($mode, $runtime, hooks $hooks)", ({ mode, runtime, hooks }) => {
	const cases = ["pm.o", "pm.o.extra"].flatMap((at) =>
		["id", "path"].flatMap((removal) => Object.keys(RELOADS).map((reload) => [at, removal, reload]))
	);

	it.each(cases)("mounted at %s, removed by %s after %s and a switch: the member is the Proxy's again", async (at, removal, reload) => {
		answerWith("one");
		api = await slothlet({
			base: resolve(FIXTURE, "api"),
			mode,
			runtime,
			silent: true,
			hook: { enabled: hooks },
			permissions: { mode: "on", policy: "allow" }
		});
		await api.pm;
		expect(api.pm.o.deep.x).toBe("one");
		await api.slothlet.api.add(at, resolve(FIXTURE, "mount"), { id: "m" });
		expect(Object.keys(api.pm.o)).toContain("extra");
		await RELOADS[reload](api);
		answerWith("two");
		await api.slothlet.api.remove(removal === "id" ? "m" : at);
		await api.pm;
		expect(api.pm.o.deep.x).toBe("two");
		expect(await api.user.read()).toBe("two");
		expect(Object.keys(api.pm.o)).toEqual(["deep"]);
	});
});
