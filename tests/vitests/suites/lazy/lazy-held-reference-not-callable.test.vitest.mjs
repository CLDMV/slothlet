/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-held-reference-not-callable.test.vitest.mjs
 *	@Date: 2026-12-11T21:35:39-08:00 (1797053739)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T14:16:08-08:00 (1797200168)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call on a chain end that is not callable — made before the folder loads, or on a held reference
 * after it — answers the engine's TypeError eager answers for the same call, not `CHAIN_NOT_CALLABLE` (#1333).
 *
 * @description
 * The issue's fixture and call, first row's form:
 *
 * ```js
 * // api/ns/deep.mjs has a plain object as its default export; api/ns/ has a second file
 * await api.ns.deep(); // lazy: CHAIN_NOT_CALLABLE; eager: TypeError "... is not a function"
 * ```
 *
 * Eager's call throws the engine's TypeError at once, named for the call site — `api.ns.deep()` names the path,
 * `d()` names `d`, `new d()` names a constructor's absence. Lazy cannot throw at once: the call is queued until
 * the folder loads, so it can only reject. The queued rows assert that the call did not throw at once, and that
 * what rejects is the engine's `TypeError` with no code — the message compared against eager's own caught error
 * for the same call only where the call text is the same (`api.ns.deep()` names the path on both sides). Held
 * references called after the load — with `await api.ns` first, inside a run, or after `restart()` — are the
 * second group, on the folder fixture: the queued settlement still answers `CHAIN_NOT_CALLABLE` there before
 * #1333, so those rows are red before #1333 and green on the fix, asserted against eager's twin for the same
 * call shape, class and absent code only (eager names the call site, the settlement names the chain's path).
 * The third group holds the same shapes on a root file — a file's stand-in already answers the engine's TypeError
 * there, so those rows are green before #1333 and stay green on the fix; they pin the file layout's parity.
 * @module tests/vitests/suites/lazy/lazy-held-reference-not-callable
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "lazy-held-reference-not-callable-base");
const BASE_FOLDER = path.join(ROOT, "tmp", "lazy-held-reference-not-callable-folder-base");
const BASE_FOLDER_MISSING = path.join(ROOT, "tmp", "lazy-held-reference-not-callable-folder-missing-base");

const HEADER = [
	"/**",
	" *",
	" *\t@Project: @cldmv/slothlet",
	" *\t@Filename: tmp/lazy-held-reference-not-callable-base/ns.mjs",
	" *\t@Date: 2026-12-11T21:35:39-08:00 (1797053739)",
	" *\t@Author: Nate Corcoran <CLDMV>",
	" *\t@Email: <Shinrai@users.noreply.github.com>",
	" *\t-----",
	" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
	" *\t@Last modified time: 2026-12-11T21:48:36-08:00 (1797054516)",
	" *\t-----",
	" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
	" *",
	" */",
	""
].join("\n");

const WRITER = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export async function callA() {",
	"\treturn await self.ns.deep();",
	"}",
	""
].join("\n");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(
		path.join(BASE, "ns.mjs"),
		[HEADER, "export const deep = { marker: true };", 'export const tag = "s";', "export const nil = null;", ""].join("\n")
	);
	rmSync(BASE_FOLDER, { recursive: true, force: true });
	mkdirSync(path.join(BASE_FOLDER, "ns"), { recursive: true });
	writeFileSync(path.join(BASE_FOLDER, "ns", "deep.mjs"), [HEADER, "export default { marker: 1 };", ""].join("\n"));
	writeFileSync(path.join(BASE_FOLDER, "ns", "other.mjs"), [HEADER, "export function other() {", '\treturn "other";', "}", ""].join("\n"));
	writeFileSync(path.join(BASE_FOLDER, "writer.mjs"), WRITER);
	rmSync(BASE_FOLDER_MISSING, { recursive: true, force: true });
	mkdirSync(path.join(BASE_FOLDER_MISSING, "ns"), { recursive: true });
	writeFileSync(
		path.join(BASE_FOLDER_MISSING, "ns", "other.mjs"),
		[HEADER, "export function other() {", '\treturn "other";', "}", ""].join("\n")
	);
	writeFileSync(path.join(BASE_FOLDER_MISSING, "writer.mjs"), WRITER);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	rmSync(BASE_FOLDER, { recursive: true, force: true });
	rmSync(BASE_FOLDER_MISSING, { recursive: true, force: true });
});

/**
 * Catch what the eager twin's identical call throws, with the same variable name the lazy row uses, so the engine
 * names both errors for the same call-site expression.
 * @param {object} api - The eager instance.
 * @param {"call"|"construct"} kind - The operation the twin makes.
 * @param {"deep"|"tag"|"nil"|"missing"} member - The member the twin reads through the unloaded folder.
 * @returns {Error} What the twin's call threw.
 */
function eagerTwin(api, kind, member) {
	// The member is read through the folder in eager mode too, so the twin's reference is the raw value.
	let thrown;
	{
		const d = api.ns[member];
		try {
			if (kind === "call") d();
			else new d();
		} catch (error) {
			thrown = error;
		}
	}
	return thrown;
}

/**
 * Catch what the eager instance's own call on the unloaded chain end throws, with the instance named `api` — the
 * queued answer names the chain's path from the root, so the twin's call has to read `api.ns.deep()` for the call
 * text to be the same on both sides and the message comparable.
 * @param {object} api - The eager instance.
 * @returns {Error} What the direct call threw, at once.
 */
function eagerTwinDirectCall(api) {
	let thrown;
	try {
		api.ns.deep();
	} catch (error) {
		thrown = error;
	}
	return thrown;
}

/**
 * Catch what the eager instance's own construction of the unloaded chain end throws, named for the same call text
 * as the queued answer, as {@link eagerTwinDirectCall} does.
 * @param {object} api - The eager instance.
 * @returns {Error} What the direct construction threw, at once.
 */
function eagerTwinDirectConstruct(api) {
	let thrown;
	try {
		new api.ns.deep();
	} catch (error) {
		thrown = error;
	}
	return thrown;
}

/**
 * Assert the caught error is the engine's TypeError, with no code, and eager's message for the same call.
 * @param {*} caught - What the lazy call rejected with.
 * @param {*} expected - What the eager twin's identical call threw.
 * @returns {void}
 */
function expectEngineTypeError(caught, expected) {
	expect(expected).toBeInstanceOf(TypeError);
	expect(caught).toBeInstanceOf(TypeError);
	expect(caught.code).toBeUndefined();
	expect(caught.message).toBe(expected.message);
}

/**
 * Assert the queued call did not throw at once — lazy queues the call, so it can only reject — and return what it
 * rejects with. Eager's twin, by contrast, threw at once: its call is made outside the queue, in the twin helper.
 * @param {function(): *} call - The call on the unloaded chain end.
 * @returns {Promise<Error>} What the call rejected with.
 */
async function queuedRejects(call) {
	let pending;
	try {
		pending = call();
	} catch (error) {
		pending = error;
	}
	// Eager throws at once; lazy cannot — the call is queued until the folder loads, so it can only reject.
	expect(pending).not.toBeInstanceOf(Error);
	let caught;
	try {
		caught = await pending;
	} catch (error) {
		caught = error;
	}
	return caught;
}

/**
 * Assert the caught error is the engine's TypeError with no code, without comparing messages — the call text
 * differs between the engines here, so only the class and the absent code are eager's parity.
 * @param {*} caught - What the lazy call rejected with.
 * @param {*} expected - What the eager twin's identical call threw.
 * @returns {void}
 */
function expectEngineTypeErrorClass(caught, expected) {
	expect(expected).toBeInstanceOf(TypeError);
	expect(caught).toBeInstanceOf(TypeError);
	expect(caught.code).toBeUndefined();
}

const RUNTIMES = ["async", "live"];

describe("a call made before the folder loads on a chain end that is not callable (#1333)", () => {
	let api;
	let eager;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		await eager?.slothlet?.shutdown?.();
		api = null;
		eager = null;
	});

	describe.each(RUNTIMES)("runtime %s", (runtime) => {
		it("await api.ns.deep() before the folder loads answers eager's TypeError", async () => {
			// The issue's form: api/ns/deep.mjs has a plain object as its default export; api/ns/ has a second file.
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			const expected = eagerTwinDirectCall(eager);
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const caught = await queuedRejects(() => api.ns.deep());
			// Same call text on both sides — the twin's call reads api.ns.deep(), and the queued answer names the
			// chain's path from the root — so the message is compared too.
			expectEngineTypeError(caught, expected);
		});

		it("await api.ns.deep() when the folder does not hold deep answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE_FOLDER_MISSING, mode: "eager", silent: true });
			const expected = eagerTwinDirectCall(eager);
			api = await slothlet({ base: BASE_FOLDER_MISSING, mode: "lazy", runtime, silent: true });
			const caught = await queuedRejects(() => api.ns.deep());
			// Same call text on both sides — the twin's call reads api.ns.deep(), and the queued answer names the
			// chain's path from the root — so the message is compared too.
			expectEngineTypeError(caught, expected);
		});

		it("await api.ns.deep.x() before the folder loads answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			try {
				eager.ns.deep.x();
			} catch (error) {
				expected = error;
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const caught = await queuedRejects(() => api.ns.deep.x());
			// Eager names the full chain (deep.x), the queued answer names the chain's end (deep): class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a held reference called before the load answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			const caught = await queuedRejects(() => d());
			// Eager names the call site (d), the queued answer names the chain's path: class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a held reference called after restart() answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				await eager.slothlet.restart();
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.slothlet.restart();
			const caught = await queuedRejects(() => d());
			// Eager names the call site (d), the queued answer names the chain's path: class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a leaf call through self answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			try {
				await eager.writer.callA();
			} catch (error) {
				expected = error;
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			let caught;
			try {
				await api.writer.callA();
			} catch (error) {
				caught = error;
			}
			// Both answers cross the leaf's async boundary, so both reject; eager names self.ns.deep, the queued
			// answer names the chain's path from the root: class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a construction before the folder loads answers eager's not-a-constructor TypeError", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			const expected = eagerTwinDirectConstruct(eager);
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const caught = await queuedRejects(() => new api.ns.deep());
			// Same call text on both sides — the twin's construction reads new api.ns.deep(), and the queued answer
			// names the chain's path from the root — so the message is compared too.
			expectEngineTypeError(caught, expected);
		});
	});
});

describe("a held reference through the folder, called after the folder has loaded (#1333)", () => {
	let api;
	let eager;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		await eager?.slothlet?.shutdown?.();
		api = null;
		eager = null;
	});

	describe.each(RUNTIMES)("runtime %s", (runtime) => {
		it("a member that is an object answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			// Eager names the call site (d), the settlement names the chain's path from the root: class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a member the folder does not hold answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER_MISSING, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER_MISSING, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			// Eager names the call site (d), the settlement names the chain's path from the root: class only.
			expectEngineTypeErrorClass(caught, expected);
		});

		it("the held reference called inside a run answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			await api.slothlet.context.run({}, async () => {
				try {
					await d();
				} catch (error) {
					caught = error;
				}
			});
			expectEngineTypeErrorClass(caught, expected);
		});

		it("a held chain called after restart() answers eager's class", async () => {
			eager = await slothlet({ base: BASE_FOLDER, mode: "eager", silent: true });
			let expected;
			{
				const d = eager.ns.deep;
				await eager.slothlet.restart();
				try {
					d();
				} catch (error) {
					expected = error;
				}
			}
			api = await slothlet({ base: BASE_FOLDER, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.slothlet.restart();
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeErrorClass(caught, expected);
		});
	});
});

describe("a reference through a root file, called on a non-callable chain end — already eager's answer before #1333 (#1333)", () => {
	let api;
	let eager;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		await eager?.slothlet?.shutdown?.();
		api = null;
		eager = null;
	});

	describe.each(RUNTIMES)("runtime %s", (runtime) => {
		it("a member that is an object answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "deep");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});

		it("a member that is a string answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "tag");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.tag;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});

		it("a member that is null answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "nil");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.nil;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});

		it("a member the folder does not hold answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "missing");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.missing;
			await api.ns;
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});

		it("a construction of the reference answers eager's not-a-constructor TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "construct", "deep");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			try {
				await new d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});

		it("the held reference called inside a run answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "deep");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.ns;
			let caught;
			await api.slothlet.context.run({}, async () => {
				try {
					await d();
				} catch (error) {
					caught = error;
				}
			});
			expectEngineTypeError(caught, expected);
		});

		it("a held chain called after restart() answers eager's TypeError", async () => {
			eager = await slothlet({ base: BASE, mode: "eager", silent: true });
			const expected = eagerTwin(eager, "call", "deep");
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			const d = api.ns.deep;
			await api.slothlet.restart();
			let caught;
			try {
				await d();
			} catch (error) {
				caught = error;
			}
			expectEngineTypeError(caught, expected);
		});
	});
});
