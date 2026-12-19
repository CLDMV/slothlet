/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-entry-caller-stick.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:01:46-08:00 (1797627706)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A timer the entering code starts in a returned run's resource leaves no caller behind (live, #1600
 * round 2).
 *
 * @description
 * A guest module enters a resource a returned `run()` made with a timer, and reads a guarded target from the timer.
 * The entry is refused for the guest wherever the rules deny it — that much is the entering module's own answer. What
 * must not happen is the entry leaving anything behind: every `run()` the host opens afterwards has to answer as the
 * host, however many times it is opened, and a plain host call outside every run keeps answering as the host. The
 * timer's call is the guest's, so its own deferred work is the guest's too; nothing of it belongs to a run the host
 * opens later.
 *
 * The same holds in every shape the reviewer's permission rows cover: a module-made resource entered by the denied
 * module, a resource the target module made itself, an entry with no run of the guest's own, and a timer started
 * inside the scope. In every shape the guest is refused the target, and going through an allowed module answers.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "live-resource-entry-caller-stick");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/guest/guest.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource with a timer of the entering call, reading a guarded value once the timer fires.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} The value, or the code of the refusal.",
		" */",
		"export function enterTimerRead(res) {",
		"\treturn res.runInAsyncScope(",
		"\t\t() =>",
		"\t\t\tnew Promise((resolve) =>",
		"\t\t\t\tsetTimeout(async () => {",
		"\t\t\t\t\ttry {",
		"\t\t\t\t\t\tresolve(await self.vault.read());",
		"\t\t\t\t\t} catch (error) {",
		"\t\t\t\t\t\tresolve(error?.code ?? String(error));",
		"\t\t\t\t\t}",
		"\t\t\t\t}, 1)",
		"\t\t\t)",
		"\t);",
		"}",
		"/**",
		" * Enter a resource with no timer of its own, reading a guarded value directly.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} The value, or the code of the refusal.",
		" */",
		"export function enterRead(res) {",
		"\treturn res.runInAsyncScope(async () => {",
		"\t\ttry {",
		"\t\t\treturn await self.vault.read();",
		"\t\t} catch (error) {",
		"\t\t\treturn error?.code ?? String(error);",
		"\t\t}",
		"\t});",
		"}",
		"/**",
		" * Enter a resource and start a timer inside its scope that outlives the entry, answering what the timer read once",
		" * it fires.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the timer read.",
		" */",
		"export function enterWithTimer(res) {",
		"\treturn new Promise((resolve) => {",
		"\t\tres.runInAsyncScope(() => {",
		"\t\t\tsetTimeout(async () => {",
		"\t\t\t\ttry {",
		"\t\t\t\t\tresolve(await self.vault.read());",
		"\t\t\t\t} catch (error) {",
		"\t\t\t\t\tresolve(error?.code ?? String(error));",
		"\t\t\t\t}",
		"\t\t\t}, 1);",
		"\t\t\treturn null;",
		"\t\t});",
		"\t});",
		"}"
	]);
	write("api/vault/vault.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * A guarded read, for the deny-rule rows.",
		" * @returns {string} The secret.",
		" */",
		"export function read() {",
		'\treturn "SECRET";',
		"}",
		"/**",
		" * A guarded write, which a later run of the host's must be able to make.",
		" * @returns {string} The marker.",
		" */",
		"export function make() {",
		'\treturn "MADE";',
		"}",
		"/**",
		" * A resource the target module makes itself.",
		" * @returns {*} The resource.",
		" */",
		"export function resource() {",
		'\treturn new AsyncResource("vault");',
		"}"
	]);
	write("api/job/job.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource in the run the call runs in (a module-made resource).",
		" * @returns {*} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"/**",
		" * Read the guarded value through an allowed module.",
		" * @returns {Promise<string>} The secret.",
		" */",
		"export function readVault() {",
		"\treturn self.vault.read();",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const MODES = ["eager", "lazy"];
const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { mode: "on", rules: [{ caller: "guest.**", target: "vault.**", effect: "deny" }] }]
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	MODES.flatMap((mode) => PERMISSIONS.map(([name, permissions]) => ({ runtime, mode, name, permissions })))
);

/**
 * What the entering code reads where the rules deny it: the refusal code with permissions on, the value with them
 * off.
 * @param {object|undefined} permissions - The instance's permission config.
 * @returns {string} The expected answer.
 */
const refused = (permissions) => (permissions ? "PERMISSION_DENIED" : "SECRET");

describe.each(MATRIX)(
	"a timer in a returned run's resource leaves no caller > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * Make a resource inside `run({ user: "root" })` and wait for the run to return.
		 * @param {function(): *} make - What makes the resource inside the run.
		 * @returns {Promise<*>} The resource.
		 */
		async function madeInHostRun(make) {
			let res;
			await api.slothlet.context.run({ user: "root" }, () => {
				res = make();
			});
			return res;
		}

		/**
		 * Whether the guest is refused the target: the refusal code with permissions on, the value with them off.
		 * @returns {string} The expected answer.
		 */
		function refusedAnswer() {
			return refused(permissions);
		}

		it("the entering call's timer is refused for the entering module", async () => {
			const res = await madeInHostRun(() => new AsyncResource("job"));
			expect(await api.guest.enterTimerRead(res)).toBe(refusedAnswer());
		});

		it("a run the host opens afterwards answers as the host", async () => {
			const res = await madeInHostRun(() => new AsyncResource("job"));
			await api.guest.enterTimerRead(res);
			await expect(api.slothlet.context.run({ user: "x" }, () => api.vault.make())).resolves.toBe("MADE");
		});

		it("nothing sticks: three later runs all answer as the host", async () => {
			const res = await madeInHostRun(() => new AsyncResource("job"));
			await api.guest.enterTimerRead(res);
			for (let count = 0; count < 3; count++) {
				await expect(api.slothlet.context.run({ user: "x" }, () => api.vault.make())).resolves.toBe("MADE");
			}
		});

		it("a plain host call outside every run still answers as the host", async () => {
			const res = await madeInHostRun(() => new AsyncResource("job"));
			await api.guest.enterTimerRead(res);
			expect(await api.vault.make()).toBe("MADE");
		});

		it("a module-made resource entered by the denied module is refused for the entering module", async () => {
			const res = await madeInHostRun(() => api.job.make());
			expect(await api.guest.enterRead(res)).toBe(refusedAnswer());
			expect(api.job.readVault()).toBe("SECRET");
		});

		it("a resource the target module made is refused for the entering module", async () => {
			const res = await madeInHostRun(() => api.vault.resource());
			expect(await api.guest.enterRead(res)).toBe(refusedAnswer());
			expect(api.job.readVault()).toBe("SECRET");
		});

		it("an entry with no run of the guest's own is refused for the entering module", async () => {
			const res = await madeInHostRun(() => new AsyncResource("job"));
			expect(await api.guest.enterRead(res)).toBe(refusedAnswer());
			expect(api.job.readVault()).toBe("SECRET");
		});

		it("a timer started inside the scope is refused for the entering module", async () => {
			const res = await madeInHostRun(() => api.job.make());
			expect(await api.guest.enterWithTimer(res)).toBe(refusedAnswer());
			expect(api.job.readVault()).toBe("SECRET");
		});
	}
);
