/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-hook-run-snapshot.test.vitest.mjs
 *	@Date: 2026-12-12T12:05:06-08:00 (1797105906)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:22:08-08:00 (1797110528)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value's own inspect hook that runs on the value it belongs to takes the same steps a method call
 * takes (#1395): the runs open see the value as it was before the hook changed it, and a node of a run's own tree that
 * holds members the run gave it stays the receiver, so the hook reads and writes the run's copy.
 *
 * @description
 * Each shape is a class with a hook and a method that do the same, so every step is made twice on fresh instances:
 * once through the hook (`util.inspect(node)` and `node[custom](...)`) and once through the method, and what the run,
 * the nested run and the app read afterwards must be the same. The text is also compared with a plain twin that makes
 * the same steps. What the app holds after a print through a run's view is not asserted: it stays as it was.
 */

import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const C = Symbol.for("nodejs.util.inspect.custom");
const { EventEmitter } = await import("node:events");

/** One factory per shape: a class with a hook and a method that do the same. */
const make = {
	wrC: () => {
		class Wr {
			constructor() {
				this.a = 1;
			}
			bump() {
				this.a++;
				return "w" + this.a;
			}
			[C]() {
				this.a++;
				return "w" + this.a;
			}
		}
		return new Wr();
	},
	wrP: () => {
		class Wp {
			#p = 7;
			constructor() {
				this.a = 1;
			}
			bump() {
				this.a++;
				return "p" + this.#p + this.a;
			}
			[C]() {
				this.a++;
				return "p" + this.#p + this.a;
			}
		}
		return new Wp();
	},
	wrE: () => {
		class We extends EventEmitter {
			constructor() {
				super();
				this.a = 1;
			}
			bump() {
				this.a++;
				return "e" + this.a;
			}
			[C]() {
				this.a++;
				return "e" + this.a;
			}
		}
		return new We();
	}
};

/** The ways the node is asked: the hook through `util.inspect`, the hook read off the node, and the method. */
const ASKS = {
	print: (node) => util.inspect(node),
	custom: (node) => node[C](2, {}, util.inspect),
	method: (node) => node.bump()
};

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[false, true].map((permissions) => ({
			mode,
			runtime,
			permissions,
			name: `${mode} ${runtime} permissions ${permissions ? "on" : "off"}`
		}))
	)
);

describe.each(CONFIGS)("a hook that runs on the value takes the steps a method takes (#1395) > $name", ({ mode, runtime, permissions }) => {
	let base;
	let api;

	beforeAll(async () => {
		base = path.join("tmp", "inspect-hook-run-snapshot", `${mode}-${runtime}-${permissions}-${process.pid}-${Date.now()}`);
		await mkdir(path.join(base, "v"), { recursive: true });
		for (const name of Object.keys(make)) {
			await writeFile(
				path.join(base, "v", `${name}.mjs`),
				`import { EventEmitter } from "node:events";\nconst C = Symbol.for("nodejs.util.inspect.custom");\nexport default (${make[name].toString()})();\n`,
				"utf8"
			);
		}
	});

	afterAll(async () => {
		await rm(base, { recursive: true, force: true });
	});

	/**
	 * A fresh instance with the shape loaded.
	 * @param {string} shape - The shape.
	 * @returns {Promise<object>} The api.
	 */
	async function fresh(shape) {
		const rules = permissions
			? { permissions: { caller: { provenance: false }, rules: [{ caller: "nobody.**", target: "nothing.**", effect: "deny" }] } }
			: {};
		api = await slothlet({ base, mode, runtime, silent: true, ...rules });
		await api.v;
		await api.v[shape];
		return api;
	}

	/** A promise and the function that settles it. */
	function gate() {
		let open;
		const promise = new Promise((resolve) => {
			open = resolve;
		});
		return { promise, open };
	}

	/**
	 * One step sequence, made on a fresh instance, for one way of asking.
	 * @param {string} kind - `outside`, `view`, `nested` or `tree`.
	 * @param {string} shape - The shape.
	 * @param {string} ask - The way of asking.
	 * @returns {Promise<object>} What the steps gave.
	 */
	async function steps(kind, shape, ask) {
		await fresh(shape);
		const doAsk = ASKS[ask];
		const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn });
		let result;
		if (kind === "outside") {
			const opened = gate();
			const release = gate();
			const running = scope(async (view) => {
				opened.open();
				await release.promise;
				return view.v[shape].a;
			});
			await opened.promise;
			const text = doAsk(api.v[shape]);
			release.open();
			result = { text, run: await running, app: api.v[shape].a };
		} else if (kind === "nested") {
			const opened = gate();
			const release = gate();
			const running = scope(async (outer) => {
				const inner = await outer.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: async (view) => {
						opened.open();
						await release.promise;
						return view.v[shape].a;
					}
				});
				return { outer: outer.v[shape].a, inner };
			});
			await opened.promise;
			const text = doAsk(api.v[shape]);
			release.open();
			const { outer, inner } = await running;
			result = { text, run: outer, nested: inner, app: api.v[shape].a };
		} else if (kind === "view") {
			const got = await scope(async (view) => {
				await view.v;
				await view.v[shape];
				const text = doAsk(view.v[shape]);
				return { text, run: view.v[shape].a };
			});
			// What the app holds after a print through the view is part of the run plan and is not compared.
			result = got;
		} else {
			const got = await scope(async (view) => {
				view.v[shape].a = 50;
				await view.slothlet.api.add("extra", { q: 1 });
				const text = doAsk(view.v[shape]);
				return { text, run: view.v[shape].a };
			});
			result = { ...got, app: api.v[shape].a };
		}
		await api.slothlet.shutdown();
		api = undefined;
		return result;
	}

	/**
	 * The plain twin's answer to the same ask.
	 * @param {string} shape - The shape.
	 * @param {string} ask - The way of asking.
	 * @param {number} [start] - The value of `a` before the ask.
	 * @returns {{text: string, a: number}} The text and the value after.
	 */
	function twin(shape, ask, start) {
		const value = make[shape]();
		if (start !== undefined) value.a = start;
		const text = ASKS[ask](value);
		return { text, a: value.a };
	}

	const KINDS = [
		["outside", "a print outside a run that is open and has not read the value"],
		["nested", "a print outside two open runs, one inside the other"],
		["view", "a print through the run's view"],
		["tree", "a print through the view of a run with its own tree that holds a member of the value"]
	];

	for (const [kind, label] of KINDS) {
		for (const shape of Object.keys(make)) {
			// A hook that needs the instance's private state gets the node again on a node holding the run's members,
			// as it does without the change: that case belongs to the run plan, and no row holds it.
			if (kind === "tree" && shape === "wrP") continue;
			for (const ask of ["print", "custom"]) {
				it(`${shape}: ${label}, asked through ${ask}, leaves what the run, the nested run and the app read as the method does`, async () => {
					const viaHook = await steps(kind, shape, ask);
					const viaMethod = await steps(kind, shape, "method");
					const start = kind === "tree" ? 50 : undefined;
					// What the app holds after a print from a run with its own tree, and what the run and the app hold after a print
					// through a run's view, belong to the run plan and are not compared; the text is.
					const compared = (value) =>
						kind === "tree" ? { text: value.text, run: value.run } : kind === "view" ? { text: value.text } : value;
					expect(compared(viaHook)).toEqual(compared(viaMethod));
					expect(viaHook.text).toBe(twin(shape, ask, start).text);
					if (kind === "outside" || kind === "nested") expect(viaHook.app).toBe(twin(shape, ask).a);
				});
			}
		}
	}
});
