/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/i18n/invalid-argument-hint.test.vitest.mjs
 *	@Date: 2026-12-12T02:05:14-08:00 (1797069914)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:35:04-08:00 (1797071704)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview INVALID_ARGUMENT's hint fits the argument it names (#1358).
 * @description
 * The code's own hint sentence was written for one argument shape: it told the caller the value must be a
 * dot-notation path string, whatever the argument actually was — an event name, a listener, a module id — so a
 * caller who passed a bad listener was advised to fix a path. The generic sentence now speaks about the argument
 * the message names, and the path advice moved to its own `HINT_INVALID_ARGUMENT_PATH` key that the throws whose
 * argument is an api path name in their options (`{ hint: "HINT_INVALID_ARGUMENT_PATH" }`, beside `cause`). Every
 * locale carries both keys at parity, and the path sentence keeps its worked example.
 *
 * The rows are language-neutral on purpose: every locale's path sentence carries the literal example 'math.add',
 * so "the hint does not mention the path example" and "it does" separate the two sentences without quoting
 * twelve translations. At the pre-fix state every row here fails: the generic sentence was the path advice (so
 * the non-path rows' `not.toContain` fails) and the path key did not exist (so the path and parity rows fail).
 *
 * @module tests/vitests/suites/i18n/invalid-argument-hint
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

// The locales the shipped language files cover — every one must carry both keys at parity (#1358).
const LOCALES = ["de-de", "en-gb", "en-us", "es-es", "es-mx", "fr-fr", "hi-in", "ja-jp", "ko-kr", "pt-br", "ru-ru", "zh-cn"];

describe.each(LOCALES)("INVALID_ARGUMENT's hint fits the argument — %s", (locale) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		await new Promise((r) => setTimeout(r, 30));
	});

	it("a non-path argument's hint is the generic sentence, not the path advice", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST });
		api.slothlet.i18n.language.set(locale);
		let thrown;
		try {
			// The argument here is an event name, not a path: the advice must not talk about dot-notation paths (#1358).
			api.slothlet.event.on(42, () => {});
		} catch (error) {
			thrown = error;
		}
		expect(thrown?.code).toBe("INVALID_ARGUMENT");
		expect(thrown.hint).toBe(api.slothlet.i18n.t("HINT_INVALID_ARGUMENT"));
		expect(thrown.hint).not.toContain("math.add");
	});

	it("a path argument's hint keeps the dot-notation advice", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST });
		api.slothlet.i18n.language.set(locale);
		let thrown;
		try {
			await api.slothlet.api.remove(42);
		} catch (error) {
			thrown = error;
		}
		expect(thrown?.code).toBe("INVALID_ARGUMENT");
		// The path advice is its own key, named in the throw's options for throws whose argument is an api path (#1358).
		expect(thrown.hint).toBe(api.slothlet.i18n.t("HINT_INVALID_ARGUMENT_PATH"));
		expect(thrown.hint).toContain("math.add");
	});

	it("both hint keys exist at parity and say different things", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST });
		api.slothlet.i18n.language.set(locale);
		const generic = api.slothlet.i18n.t("HINT_INVALID_ARGUMENT");
		const path = api.slothlet.i18n.t("HINT_INVALID_ARGUMENT_PATH");
		// A missing key answers as the "Error: <key>" placeholder: neither key may be missing (#1358).
		expect(generic).not.toBe("Error: HINT_INVALID_ARGUMENT");
		expect(path).not.toBe("Error: HINT_INVALID_ARGUMENT_PATH");
		expect(generic).not.toContain("math.add");
		expect(path).toContain("math.add");
		expect(generic).not.toBe(path);
	});
});

describe("the argument the throw names decides its hint (en-us)", () => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		await new Promise((r) => setTimeout(r, 30));
	});

	const start = async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST });
		api.slothlet.i18n.language.set("en-us");
	};

	/** Catch the INVALID_ARGUMENT a call throws, or fail the row naming the call that did not throw. */
	const thrown = async (call) => {
		try {
			await call();
		} catch (error) {
			if (error?.code === "INVALID_ARGUMENT") return error;
			throw error;
		}
		return null;
	};

	it.each([
		["reload's path or module id", () => api.slothlet.api.reload(42)],
		["leaves' moduleID or mount endpoint", () => api.slothlet.api.leaves(42)],
		["pin.as' node path", () => api.slothlet.pin.as(42)],
		["check.call's caller path", () => api.slothlet.permissions.global.check.call(42, "math.add")],
		["check.call's target path", () => api.slothlet.permissions.global.check.call("client.app", 42)]
	])("%s takes the path hint", async (_name, call) => {
		await start();
		const error = await thrown(call);
		expect(error).not.toBeNull();
		// The path advice is its own key, named in the throw's options (#1358).
		expect(error.hint).toBe(api.slothlet.i18n.t("HINT_INVALID_ARGUMENT_PATH"));
		expect(error.hint).toContain("math.add");
	});

	it.each([
		["sanitize's string to sanitize", () => api.slothlet.sanitize(42)],
		["event.on's listener", () => api.slothlet.event.on("evt", 42)]
	])("%s takes the generic hint", async (_name, call) => {
		await start();
		const error = await thrown(call);
		expect(error).not.toBeNull();
		expect(error.hint).toBe(api.slothlet.i18n.t("HINT_INVALID_ARGUMENT"));
		expect(error.hint).not.toContain("math.add");
	});

	it("the selector rides in the options: details carry exactly argument, expected and received", async () => {
		await start();
		const error = await thrown(() => api.slothlet.api.remove(42));
		expect(error).not.toBeNull();
		expect(Object.keys(error.details)).toEqual(["argument", "expected", "received"]);
	});
});
