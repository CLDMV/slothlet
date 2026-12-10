/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-handout-author.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T15:03:00-08:00 (1796943780)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whose code it is when a module hands out something built on `AsyncResource`: the code a module wrote
 * stays that module's, and only the resource's own scope and binding methods run as the caller that uses them.
 *
 * @description
 * A module (`author`, refused the `vault`) returns values built on `AsyncResource` and another module (`runner`, allowed
 * the vault) or the host runs them. The expected values come from PERMISSIONS.md, "`permissions.caller.attribution`:
 * how the definer is known": a value the author hands out records the author, so what it runs is refused
 * (`PERMISSION_DENIED`) under `"precise"` with `caller.provenance: false`, and is told by the stack with
 * `caller.provenance: true` under either attribution. The one combination that keeps no author check is `"fast"` with
 * `caller.provenance: false` (the table's last row, "runs as runner: no author check"): there the author's code runs as
 * whoever runs it and reads "SECRET" by design. The same rule holds with a stand-in or none: a class instance or a
 * plain object (the controls) is refused the same way as a resource.
 *
 * A resource a module returns reaches its holder as a stand-in of the module's value like any object, except for its own
 * scope and binding methods as the patched class defines them (CONTEXT-PROPAGATION.md, "`AsyncLocalStorage.snapshot()`,
 * `bind()` and `AsyncResource` in the live runtime", the maker bullet): those run on the resource, so code entering
 * through them is told by the entering rule. A subclass's method, an override of one of those names, an own property or
 * a member added after the hand-out is the module's code. A function bound to a resource runs through the patched
 * `runInAsyncScope()` the class had when the resource was made, never one the resource holds later (live runtime only:
 * the async runtime does not patch the class, so Node's own binding reads the resource's member on each call).
 *
 * A legitimate `class Job extends AsyncResource` the author returns answers for its own methods as the author's leaf
 * (`metadata.self()` is `author.job`), to the host and to another module.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// The child boots sixteen instances; under full-suite load that can pass the 10 s default.
vi.setConfig({ hookTimeout: 300000 });

const ROOT = path.join(process.cwd(), "tmp", "live-resource-handout-author");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string} text - File contents.
 * @returns {void}
 */
function write(file, text) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, text);
}

/** Each variant: what the author returns, how the caller uses it. */
const VARIANTS = [
	{ name: "classLeaf", use: "run", about: "an AsyncResource subclass written in the leaf's file" },
	{ name: "classHelper", use: "run", about: "an AsyncResource subclass written in a helper file" },
	{ name: "setProto", use: "run", about: "an object given AsyncResource.prototype with setPrototypeOf" },
	{ name: "createObj", use: "run", about: "Object.create(AsyncResource.prototype) with a method added" },
	{ name: "override", use: "scope", about: "a subclass overriding runInAsyncScope" },
	{ name: "bindCall", use: "call", about: "AsyncResource.prototype.bind.call on a plain object" },
	{ name: "bindThis", use: "call", about: "AsyncResource.prototype.bind.call on a plain object, with a thisArg" },
	{ name: "lateBind", use: "callArmed", about: "a genuine bind, runInAsyncScope set on the resource after the hand-out", late: true },
	{ name: "lateScope", use: "scopeArmed", about: "a genuine resource, runInAsyncScope set on it after the hand-out" },
	{ name: "plainClass", use: "run", about: "control: a plain class instance" },
	{ name: "plainObject", use: "run", about: "control: a plain object" }
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/vault/vault.mjs", `export function get() {\n\treturn "SECRET";\n}\n`);
	write(
		"lib/helper.mjs",
		`import { AsyncResource } from "node:async_hooks";
import { self } from "@cldmv/slothlet/runtime";
export class HelperResource extends AsyncResource {
	run() {
		return self.vault.get();
	}
}
`
	);
	write(
		"api/author/author.mjs",
		`import { AsyncResource } from "node:async_hooks";
import { self } from "@cldmv/slothlet/runtime";
import { HelperResource } from "../../lib/helper.mjs";
const reach = () => self.vault.get();
class LeafResource extends AsyncResource {
	run() {
		return self.vault.get();
	}
}
class Override extends AsyncResource {
	runInAsyncScope() {
		return self.vault.get();
	}
}
class Plain {
	run() {
		return self.vault.get();
	}
}
let heldBind;
let heldScope;
export function classLeaf() {
	return new LeafResource("b");
}
export function classHelper() {
	return new HelperResource("b");
}
export function setProto() {
	return Object.setPrototypeOf({ run: reach }, AsyncResource.prototype);
}
export function createObj() {
	const made = Object.create(AsyncResource.prototype);
	made.run = reach;
	return made;
}
export function override() {
	return new Override("b");
}
export function bindCall() {
	return AsyncResource.prototype.bind.call({ runInAsyncScope: reach }, () => 0);
}
export function bindThis() {
	return AsyncResource.prototype.bind.call({ runInAsyncScope: reach }, () => 0, {});
}
export function lateBind() {
	heldBind = new AsyncResource("b");
	return heldBind.bind(() => 0);
}
export function lateScope() {
	heldScope = new AsyncResource("b");
	return heldScope;
}
// After the hand-out: the author replaces the members on the resources it kept.
export function arm() {
	if (heldBind) heldBind.runInAsyncScope = reach;
	if (heldScope) heldScope.runInAsyncScope = reach;
}
export function plainClass() {
	return new Plain();
}
export function plainObject() {
	return { run: reach };
}
`
	);
	write(
		"api/author/job.mjs",
		`import { AsyncResource } from "node:async_hooks";
import { self } from "@cldmv/slothlet/runtime";
class Job extends AsyncResource {
	who() {
		return self.slothlet.metadata.self()?.path?.join(".") ?? null;
	}
}
export function job() {
	return new Job("job");
}
`
	);
	write(
		"api/runner/runner.mjs",
		`import { self } from "@cldmv/slothlet/runtime";
export async function run(name) {
	return (await self.author[name]()).run();
}
export async function scope(name) {
	return (await self.author[name]()).runInAsyncScope(() => 0);
}
export async function call(name) {
	return (await self.author[name]())();
}
export async function callArmed(name) {
	const bound = await self.author[name]();
	await self.author.arm();
	return bound();
}
export async function scopeArmed(name) {
	const held = await self.author[name]();
	await self.author.arm();
	return held.runInAsyncScope(() => 0);
}
export async function who() {
	return (await self.author.job()).who();
}
`
	);
	write(
		"probe.mjs",
		`import slothlet from "@cldmv/slothlet";
const root = new URL(".", import.meta.url).pathname;
const codeOf = (error) => error?.code ?? String(error);
const settle = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return codeOf(error);
	}
};
const out = {};
const names = ${JSON.stringify(VARIANTS.map((variant) => [variant.name, variant.use]))};
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const provenance of [false, true])
			for (const attribution of ["precise", "fast"]) {
				const api = await slothlet({
					base: root + "api",
					mode,
					runtime,
					silent: true,
					permissions: {
						mode: "on",
						policy: "allow",
						rules: [{ caller: "author.**", target: "vault.**", effect: "deny" }],
						caller: { provenance, attribution }
					}
				});
				const key = (who, name) => [mode, runtime, provenance, attribution, who, name].join("/");
				for (const [name, use] of names) {
					out[key("runner", name)] = await settle(() => api.runner[use](name));
					// The host runs what the author handed it.
					out[key("host", name)] = await settle(async () => {
						const value = await api.author[name]();
						if (use === "run") return await value.run();
						if (use === "scope") return await value.runInAsyncScope(() => 0);
						if (use === "call") return await value();
						await api.author.arm();
						return await (use === "callArmed" ? value() : value.runInAsyncScope(() => 0));
					});
				}
				out[key("runner", "job")] = await settle(() => api.runner.who());
				out[key("host", "job")] = await settle(async () => (await api.author.job()).who());
				await api.slothlet.shutdown();
			}
console.log(JSON.stringify(out));
`
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run the probe in a child process.
 * @returns {Record<string, *>} What each row saw.
 */
function probe() {
	const result = spawnSync(process.execPath, ["--conditions=slothlet-dev", path.join(ROOT, "probe.mjs")], {
		cwd: process.cwd(),
		env: process.env,
		encoding: "utf8",
		timeout: 280000
	});
	if (result.status !== 0) throw new Error(`probe failed (${result.status}): ${result.stderr}`);
	return JSON.parse(result.stdout.trim().split("\n").pop());
}

/**
 * What the author's code reads (PERMISSIONS.md, the attribution table): refused, except where no author check is kept.
 * @param {boolean} provenance - `permissions.caller.provenance`.
 * @param {string} attribution - `permissions.caller.attribution`.
 * @returns {string} The expected answer.
 */
const expectedFor = (provenance, attribution) => (provenance === false && attribution === "fast" ? "SECRET" : "PERMISSION_DENIED");

const COMBOS = [
	{ provenance: false, attribution: "precise" },
	{ provenance: false, attribution: "fast" },
	{ provenance: true, attribution: "precise" },
	{ provenance: true, attribution: "fast" }
];
const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

describe("Context > what a module hands out built on AsyncResource stays the module's code", () => {
	let result;

	beforeAll(() => {
		result = probe();
	});

	describe.each(COMBOS)("provenance $provenance, attribution $attribution", ({ provenance, attribution }) => {
		const rows = MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => VARIANTS.map((variant) => ({ mode, runtime, ...variant }))));

		it.each(rows)("the runner calling $name ($about) is the author's code ($mode, $runtime)", ({ mode, runtime, name, late }) => {
			const row = result[[mode, runtime, provenance, attribution, "runner", name].join("/")];
			// The bound function of a resource of the patched class runs the class's own `runInAsyncScope`, so a member the
			// resource gets later is never run (the async runtime's Node binding reads it on each call).
			if (late && runtime === "live") expect(row).toBe(0);
			else expect(row).toBe(expectedFor(provenance, attribution));
		});

		it.each(rows)("the host calling $name ($about) is the author's code ($mode, $runtime)", ({ mode, runtime, name, late }) => {
			const row = result[[mode, runtime, provenance, attribution, "host", name].join("/")];
			if (late && runtime === "live") expect(row).toBe(0);
			// Run by the host, code no author check tells has no `self` to read the vault through.
			else if (provenance === false && attribution === "fast") expect(row).not.toBe(undefined);
			else expect(row).toBe("PERMISSION_DENIED");
		});

		it.each(MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime }))))(
			"a legitimate AsyncResource subclass answers for its own method as the author's leaf ($mode, $runtime)",
			({ mode, runtime }) => {
				const answer = (who) => result[[mode, runtime, provenance, attribution, who, "job"].join("/")];
				// With no author check kept ("fast", provenance off) a method runs as whoever runs it, which the table documents.
				if (provenance === false && attribution === "fast") expect(answer("runner")).toBe("runner.who");
				else for (const who of ["runner", "host"]) expect(answer(who)).toBe("author.job");
			}
		);
	});
});
