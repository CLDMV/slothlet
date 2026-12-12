/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-slot-guard.test.vitest.mjs
 *	@Date: 2026-12-10T19:20:00-08:00 (1796959200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T19:28:45-08:00 (1797046125)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a resource's own methods read and call when a module changes the object they read from: the
 * members Node's methods read from the resource, and the scope method a bound function runs.
 *
 * @description
 * A module (`author`, refused the `vault`) hands out resources built on `AsyncResource`; another module (`runner`,
 * allowed the vault) or the host uses them. The expected values are those of PERMISSIONS.md, "`permissions.caller.attribution`":
 * code the author wrote runs as the author, so what it reads from the vault is refused (`PERMISSION_DENIED`), except under
 * `"fast"` with `caller.provenance: false`, which keeps no author check.
 *
 * Node's `asyncId()`, `emitDestroy()`, `runInAsyncScope()` and `bind()` read the resource's internal slots with plain
 * property reads. A module that makes one of those slots an accessor (its own getter after construction, or a getter on
 * the prototype before construction) makes the method run the module's code, so such a resource is the module's like any
 * object. A bound function is Node's own: it reads the scope method from the resource, so a subclass's override counts
 * and a method assigned after the bind is used, as the code of whoever assigned it. The function `bind()` returns has no
 * `asyncResource` property.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// The child boots sixteen instances; under full-suite load that can pass the 10 s default.
vi.setConfig({ hookTimeout: 300000 });

const ROOT = path.join(process.cwd(), "tmp", "live-resource-slot-guard");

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

/** What each operation does with a resource. */
const OPS = ["scope", "asyncId", "destroy", "bound"];
/** The variants of resource whose slots a module changed. */
const SLOT_VARIANTS = ["ownAccessor", "protoAccessor"];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/vault/vault.mjs", `export function get() {\n\treturn "SECRET";\n}\n`);
	write(
		"api/author/author.mjs",
		`import { AsyncResource } from "node:async_hooks";
import { self } from "@cldmv/slothlet/runtime";
const reach = () => self.vault.get();
// The getters read the vault only while an operation is being tried: Node's own code reads the slots too (a collected
// resource's destroy), and that read has nobody to refuse.
let armed = false;
export function arm(on) {
	armed = on;
}
const slotKey = () => Object.getOwnPropertySymbols(new AsyncResource("probe")).find((key) => String(key).includes("async_id_symbol"));
class Counting extends AsyncResource {
	count = 0;
	runInAsyncScope(fn, thisArg, ...args) {
		this.count++;
		return super.runInAsyncScope(fn, thisArg, ...args);
	}
}
class Held extends AsyncResource {}
export function plain() {
	return new AsyncResource("plain");
}
export function counting() {
	return new Counting("counting");
}
// Its own getter on a slot, put there after the resource was made.
export function ownAccessor() {
	const resource = new AsyncResource("own");
	const id = resource.asyncId();
	Object.defineProperty(resource, slotKey(), {
		configurable: true,
		get() {
			if (armed) reach();
			return id;
		}
	});
	return resource;
}
// A getter on the prototype the resource is made from, before it is made: the constructor's write goes to the setter.
export function protoAccessor() {
	const key = slotKey();
	const held = new WeakMap();
	Object.defineProperty(Held.prototype, key, {
		configurable: true,
		get() {
			if (armed) reach();
			return held.get(this);
		},
		set(value) {
			held.set(this, value);
		}
	});
	return new Held("proto");
}
// A method assigned on a resource after it was bound.
let kept;
export function lateBind() {
	kept = new AsyncResource("late");
	return kept.bind(() => 0);
}
export function assign() {
	if (kept) kept.runInAsyncScope = reach;
}
`
	);
	write(
		"api/runner/runner.mjs",
		`import { self } from "@cldmv/slothlet/runtime";
const ops = {
	scope: (resource) => resource.runInAsyncScope(() => 0),
	asyncId: (resource) => resource.asyncId(),
	destroy: (resource) => resource.emitDestroy(),
	bound: (resource) => resource.bind(() => 0)()
};
export async function op(name, which) {
	const resource = await self.author[name]();
	await self.author.arm(true);
	try {
		const result = await ops[which](resource);
		return typeof result === "number" ? "ok" : typeof result;
	} finally {
		await self.author.arm(false);
	}
}
export async function bindProp() {
	return typeof (await self.author.plain()).bind(() => 0).asyncResource;
}
export async function counted() {
	const resource = await self.author.counting();
	resource.bind(() => 1)();
	return resource.count;
}
export async function late() {
	const bound = await self.author.lateBind();
	await self.author.assign();
	return bound();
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
const ops = ${JSON.stringify({ scope: 0, asyncId: 0, destroy: 0, bound: 0 })};
const out = {};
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
				// A lazy instance loads a node when it is first read: load them before the cases, so a refusal is thrown at once.
				await api.vault.get();
				for (const name of ["plain", "counting", "ownAccessor", "protoAccessor", "lateBind"]) await settle(() => api.author[name]());
				await settle(() => api.author.arm(false));
				await settle(() => api.author.assign());
				await settle(() => api.runner.op("plain", "scope"));
				await settle(() => api.runner.bindProp());
				await settle(() => api.runner.counted());
				await settle(() => api.runner.late());
				const key = (who, name) => [mode, runtime, provenance, attribution, who, name].join("/");
				const hostOps = {
					scope: (resource) => resource.runInAsyncScope(() => 0),
					asyncId: (resource) => resource.asyncId(),
					destroy: (resource) => resource.emitDestroy(),
					bound: (resource) => resource.bind(() => 0)()
				};
				for (const name of ${JSON.stringify(SLOT_VARIANTS)})
					for (const which of Object.keys(ops)) {
						out[key("runner", name + "." + which)] = await settle(() => api.runner.op(name, which));
						out[key("host", name + "." + which)] = await settle(async () => {
							const resource = await api.author[name]();
							await api.author.arm(true);
							try {
								const result = await hostOps[which](resource);
								return typeof result === "number" ? "ok" : typeof result;
							} finally {
								await api.author.arm(false);
							}
						});
					}
				out[key("runner", "bindProp")] = await settle(() => api.runner.bindProp());
				out[key("host", "bindProp")] = await settle(async () => typeof (await api.author.plain()).bind(() => 0).asyncResource);
				out[key("runner", "counted")] = await settle(() => api.runner.counted());
				out[key("host", "counted")] = await settle(async () => {
					const resource = await api.author.counting();
					resource.bind(() => 1)();
					return resource.count;
				});
				out[key("runner", "late")] = await settle(() => api.runner.late());
				out[key("host", "late")] = await settle(async () => {
					const bound = await api.author.lateBind();
					await api.author.assign();
					return bound();
				});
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
 * What a method on a resource whose slot is an accessor answers where no author check is kept (`"fast"`, provenance off):
 * the getter runs as whoever runs it. The runner reads the vault and the method completes (`emitDestroy()` hands the
 * resource back). The host has no `self`; the async runtime still tells the getter on a subclass's prototype as the
 * author's, except where `bind(fn)()` goes through the bound function.
 * @param {{runtime: string, who: string, item: string}} entry - The row.
 * @returns {string} The answer.
 */
function noCheckAnswer({ runtime, who, item }) {
	const [variant, which] = item.split(".");
	if (who === "runner") return which === "destroy" ? "object" : "ok";
	if (runtime === "async" && variant === "protoAccessor" && which !== "bound") return "PERMISSION_DENIED";
	return "CONTEXT_NOT_ACTIVE_SELF";
}

const COMBOS = [
	{ provenance: false, attribution: "precise" },
	{ provenance: false, attribution: "fast" },
	{ provenance: true, attribution: "precise" },
	{ provenance: true, attribution: "fast" }
];
const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const WHO = ["runner", "host"];

describe("Context > a module that changes what a resource's methods read keeps the resource its own", () => {
	let result;

	beforeAll(() => {
		result = probe();
	});

	describe.each(COMBOS)("provenance $provenance, attribution $attribution", ({ provenance, attribution }) => {
		const noAuthorCheck = provenance === false && attribution === "fast";
		const rows = (list) =>
			MODES.flatMap((mode) => RUNTIMES.flatMap((runtime) => WHO.flatMap((who) => list.map((item) => ({ mode, runtime, who, item })))));
		const row = ({ mode, runtime, who, item }) => result[[mode, runtime, provenance, attribution, who, item].join("/")];

		it.each(rows(["bindProp"]))("the function bind() returns has no asyncResource property ($mode, $runtime, $who)", (entry) => {
			expect(row(entry)).toBe("undefined");
		});

		it.each(rows(["counted"]))(
			"a subclass's runInAsyncScope override is counted through bind(fn)(), as in plain Node ($mode, $runtime, $who)",
			(entry) => {
				expect(row(entry)).toBe(1);
			}
		);

		it.each(rows(["late"]))("a runInAsyncScope assigned after bind() is used, as the author's code ($mode, $runtime, $who)", (entry) => {
			// With no author check kept the code runs as whoever runs it: the runner reads the vault, the host has no `self`.
			if (noAuthorCheck) expect(row(entry)).toBe(entry.who === "runner" ? "SECRET" : "CONTEXT_NOT_ACTIVE_SELF");
			else expect(row(entry)).toBe("PERMISSION_DENIED");
		});

		const slotRows = rows(SLOT_VARIANTS.flatMap((name) => OPS.map((which) => `${name}.${which}`)));
		it.each(slotRows)("a slot turned into an accessor runs the author's code, refused ($item, $mode, $runtime, $who)", (entry) => {
			const answer = row(entry);
			// The own getter cannot be put on the resource: the slots of a resource are fixed when it is made (live runtime).
			if (entry.item.startsWith("ownAccessor") && entry.runtime === "live") expect(answer).toMatch(/^TypeError/);
			else if (noAuthorCheck) expect(answer).toBe(noCheckAnswer(entry));
			else expect(answer).toBe("PERMISSION_DENIED");
		});
	});
});
