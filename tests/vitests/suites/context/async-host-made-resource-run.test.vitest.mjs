/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-host-made-resource-run.test.vitest.mjs
 *	@Date: 2026-12-20T11:50:04-08:00 (1797796204)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:50:04-08:00 (1797796204)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A resource the host makes in the scope of a resource a module's run entered keeps no run of its own: code
 * that enters it later runs in the run around its own entry, on the async and the live runtime (#1524).
 *
 * @description
 * `guest` opens `run({ user: "visitor" })` and enters a resource of the host's inside it. The host's function makes a second
 * resource there. Only the file that made a resource keeps the run it was made in, and the host made this one, so:
 *
 * - `guest` entering it from `run({ user: "second" })` reads `second`, and so does it after an `await` and in a timer of
 *   the scope; `other` entering it from a run of its own reads that run; `guest` entering it with no run around the entry
 *   reads nothing.
 * - Where `guest`'s own callback made it there, `guest` entering it from `second` reads `visitor`: its maker's file keeps the
 *   run.
 *
 * Each is read while `visitor` is open and after it has returned, with permissions on and off.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-host-made-resource-run");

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

/**
 * The source of a module's leaves that read a resource from inside a run of its own, after an `await`, in a timer, and with
 * no run around the entry.
 * @param {string} run - The user the module's own run carries.
 * @returns {string[]} The file's lines.
 */
function readers(run) {
	return [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and read the context there.",
		" * @param {object} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function read(res) {",
		`\treturn self.slothlet.context.run({ user: "${run}" }, () => res.runInAsyncScope(() => context.user ?? null));`,
		"}",
		"/**",
		" * Enter a resource inside the module's own run and read the context there after an `await`.",
		" * @param {object} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function readAwait(res) {",
		`\treturn self.slothlet.context.run({ user: "${run}" }, () =>`,
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\tawait null;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}",
		"/**",
		" * Enter a resource inside the module's own run and read the context there in a timer.",
		" * @param {object} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function readTimer(res) {",
		`\treturn self.slothlet.context.run({ user: "${run}" }, () =>`,
		"\t\tres.runInAsyncScope(() => new Promise((resolve) => setTimeout(() => resolve(context.user ?? null))))",
		"\t);",
		"}",
		"/**",
		" * Enter a resource with no run around the entry and read the context there.",
		" * @param {object} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function bare(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}"
	];
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/guest/readers.mjs", readers("second"));
	write("api/other/readers.mjs", readers("otherrun"));
	write("api/guest/visit.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		' * Open `run({ user: "visitor" })`, make a resource of the module\'s own there and hand it to the host. The run stays open',
		" * until the gate resolves.",
		" * @param {Promise<void>} gate - Resolved by the host to let the run return.",
		" * @param {Function} opened - Called with the resource it made.",
		" * @returns {Promise<null>} Null once the run has returned.",
		" */",
		"export async function held(gate, opened) {",
		'\tawait self.slothlet.context.run({ user: "visitor" }, async () => {',
		'\t\topened(new AsyncResource("scope"));',
		"\t\tawait gate;",
		"\t});",
		"\treturn null;",
		"}",
		"/**",
		" * Make a resource of the module's own, in whatever scope the host called this from.",
		" * @returns {object} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("made");',
		"}",
		"/**",
		' * Enter a resource inside `run({ user: "second" })` from the file that makes resources, and read the context there.',
		" * @param {object} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function readSecond(res) {",
		'\treturn self.slothlet.context.run({ user: "second" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { mode: "on", policy: "allow" }]
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) => PERMISSIONS.map(([name, permissions]) => ({ runtime, mode, name, permissions })))
);

describe.each(MATRIX)(
	"a resource the host made in the scope of a resource of a module's run > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
			await api.guest;
			await api.other;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * Run `use` with a resource made in the scope of one `guest`'s `visitor` run made, while the run is open and after it has
		 * returned. `make` runs in the scope the host entered, and what it returns is the resource handed to `use`.
		 * @param {boolean} open - Whether the run is still open when `use` is called.
		 * @param {function(): object} make - Makes the resource inside the scope.
		 * @param {function(object): Promise<void>} use - What is done with the resource.
		 * @returns {Promise<void>} Nothing.
		 */
		async function inVisitorScope(open, make, use) {
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let scope;
			const visit = api.guest.visit.held(gate, (resource) => (scope = resource));
			try {
				let made;
				scope.runInAsyncScope(() => {
					made = make();
				});
				if (!open) {
					release();
					await visit;
				}
				await use(made);
			} finally {
				release();
				await visit;
			}
		}

		/**
		 * `inVisitorScope()` with a resource the host's own function makes.
		 * @param {boolean} open - Whether the run is still open when `use` is called.
		 * @param {function(object): Promise<void>} use - What is done with the resource.
		 * @returns {Promise<void>} Nothing.
		 */
		const withHostMade = (open, use) => inVisitorScope(open, () => new AsyncResource("made"), use);

		describe.each([
			["while the run is open", true],
			["after the run has returned", false]
		])("%s", (_, open) => {
			it("guest entering it from a run of its own reads that run", async () => {
				await withHostMade(open, async (made) => expect(await api.guest.readers.read(made)).toBe("second"));
			});

			it("guest entering it from a run of its own reads that run after an await", async () => {
				await withHostMade(open, async (made) => expect(await api.guest.readers.readAwait(made)).toBe("second"));
			});

			it("guest entering it from a run of its own reads that run in a timer of the scope", async () => {
				await withHostMade(open, async (made) => expect(await api.guest.readers.readTimer(made)).toBe("second"));
			});

			it("other entering it from a run of its own reads that run", async () => {
				await withHostMade(open, async (made) => expect(await api.other.readers.read(made)).toBe("otherrun"));
			});

			it("guest entering it with no run around the entry reads nothing", async () => {
				await withHostMade(open, async (made) => expect(await api.guest.readers.bare(made)).toBe(null));
			});

			it("a resource guest's own call made there keeps the run it was made in for guest's file that made it", async () => {
				await inVisitorScope(
					open,
					() => api.guest.visit.make(),
					async (made) => expect(await api.guest.visit.readSecond(made)).toBe("visitor")
				);
			});
		});
	}
);
