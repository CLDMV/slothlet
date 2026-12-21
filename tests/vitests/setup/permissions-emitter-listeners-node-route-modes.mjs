/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/permissions-emitter-listeners-node-route-modes.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:28:03-08:00 (1797762483)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared body of the permissions-emitter-listeners-node-route-modes tests (#1761): an emitter node's
 * listener table changed by a module, under every mode: a rule refusing the leaf that registered a listener, the same
 * with a rule refusing writes where the emitter is, no rule, and the permission system off and disabled.
 *
 * @description
 * Fixture `api_test_emitter_listeners_node_route`. Outside a run and inside one, the host's with full and with partial
 * isolation and one the reading leaf opens itself. A module's own listener, its own `once` listener's `.listener`
 * included, comes back as the function it registered by every route; a listener it adds and takes off, with the
 * emitter's methods or Node's own run on the node, is gone; a table it puts in place of the emitter's reaches the
 * emitter; a setter, getter or prototype it puts on the table sees what Node stores there only as the module may have
 * it; too many listeners warn once (twice at a limit of 1, where Node marks the list it built and the table holds a
 * copy); a list it writes or copies into the table keeps its data members and is stored as a copy, never as the list
 * the module holds. A module refused writes
 * where the emitter is is refused each change.
 *
 * The cases are spread over the `suites/permissions/permissions-emitter-listeners-node-route-modes-*.test.vitest.mjs`
 * files by mode, runtime and attribution (see the exported `describe…` function) so each file finishes in a few
 * minutes; together they run every case.
 * @module tests/vitests/setup/permissions-emitter-listeners-node-route-modes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "./vitest-helper.mjs";

const BASE = resolve("api_tests/api_test_emitter_listeners_node_route/api");
const DENY_REGISTRAR = [{ caller: "guest.**", target: "registrar.**", effect: "deny" }];
const DENY_WRITES = [
	{ caller: "guest.**", target: "lay.**:write", effect: "deny" },
	{ caller: "guest.**", target: "plain.**:write", effect: "deny" }
];

/** Each emitter the guest reads, and where the host reaches it. */
const EMITTERS = {
	layAlone: (api) => api.lay.alone,
	plainAlone: (api) => api.plain.alone,
	layNest: (api) => api.lay.nest.bus,
	plainNest: (api) => api.plain.nest.bus,
	sharedLay: (api) => api.shared.lay,
	sharedPlain: (api) => api.shared.plain
};
const NODE_SHAPES = Object.keys(EMITTERS);
const ROUTES = [
	"listeners",
	"rawListeners",
	"call",
	"bind",
	"reflect",
	"getEventListeners",
	"protoListeners",
	"protoRawListeners",
	"events",
	"reflectEvents",
	"valuesEvents",
	"describedEvents"
];
const PLACES = ["outside", "full", "partial", "leafRun"];
const OWN = { found: true, result: "own" };
const REFUSED_CALL = { refused: "PERMISSION_DENIED" };
const REFUSED_WRITE = { error: "PERMISSION_DENIED" };

/**
 * Each mode a row is read under: a rule refusing the registering leaf, the same with one refusing writes where the
 * emitters are, no rule, and the permission system off and disabled.
 * @type {Record<string, object>}
 */
const MODES = {
	deny: { policy: "allow", rules: DENY_REGISTRAR },
	denyWrite: { policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] },
	allow: { policy: "allow", rules: [] },
	off: { mode: "off" },
	disabled: { mode: "disabled" }
};
/**
 * Whether the rule refusing writes reaches an emitter: those under `lay` and `plain`, not the shared ones.
 * @param {string} name - Which emitter.
 * @returns {boolean} True when a write there is refused.
 */
const writeRefused = (name) => !name.startsWith("shared");

/** How a module copies an object of its own onto the table (see `copyInto` in the guest probe). */
const COPY_VIAS = ["extend", "assign", "forIn"];

/** How a module puts something on the table that sees what Node stores there (see `capture` in the guest probe). */
const CAPTURES = ["define", "proto", "proxyProto"];

/**
 * The same answer at every place given.
 * @param {*} answer - The answer.
 * @param {string[]} [places] - The places.
 * @returns {Record<string, *>} The answers by place.
 */
const everyPlace = (answer, places = PLACES) => Object.fromEntries(places.map((place) => [place, answer]));

/**
 * The same answer under every mode of {@link MODES}.
 * @param {*} answer - The answer.
 * @returns {Record<string, *>} The answers by mode.
 */
const allModes = (answer) => Object.fromEntries(Object.keys(MODES).map((mode) => [mode, answer]));

/**
 * What the reader's own listener answers by each route at every place: the function it registered.
 * @returns {Record<string, Record<string, *>>} The answers by place and route.
 */
const ownAnswers = () => everyPlace(Object.fromEntries(ROUTES.map((how) => [how, OWN])));

/**
 * Describe the cases for the modes, runtimes and attributions given.
 * @param {object} [options] - Which configurations.
 * @param {string[]} [options.modes] - The modes.
 * @param {string[]} [options.runtimes] - The runtimes.
 * @param {string[]} [options.attributions] - The values of `caller.attribution`.
 * @returns {void}
 * @example
 * describeNodeRouteModes({ modes: ["eager"], runtimes: ["async"] });
 */
export function describeNodeRouteModes({
	modes = ["eager", "lazy"],
	runtimes = ["async", "live"],
	attributions = ["precise", "fast"]
} = {}) {
	const selected = [];
	for (const mode of modes)
		for (const runtime of runtimes) for (const attribution of attributions) selected.push({ mode, runtime, attribution });
	describe.each(selected)(
		"Permissions > an emitter node's listener table changed under every mode (#1761) > $mode / $runtime / $attribution",
		(settings) => {
			let api;

			afterEach(async () => {
				await api?.registrar.reg.clear();
				await api?.slothlet.shutdown();
				api = undefined;
			});

			/**
			 * Boot the fixture, load every node and register the registrar's listeners.
			 * @param {object} permissions - The permissions config, without the attribution.
			 * @param {boolean} [register=true] - Whether the registrar registers its listeners.
			 * @returns {Promise<void>}
			 */
			const boot = async (permissions, register = true) => {
				api = await slothlet({
					base: BASE,
					mode: settings.mode,
					runtime: settings.runtime,
					silent: true,
					permissions: { ...permissions, caller: { attribution: settings.attribution } }
				});
				for (const [folder, file] of [
					["lay", "alone"],
					["plain", "alone"],
					["lay", "nest"],
					["plain", "nest"],
					["shared", "lay"],
					["shared", "plain"],
					["registrar", "reg"],
					["guest", "probe"]
				])
					await api[folder][file];
				if (register) await api.registrar.reg.register();
			};

			/**
			 * Take every route back to the reader's own listener at each place, as the guest's leaf does.
			 * @param {string} name - Which emitter.
			 * @returns {Promise<Record<string, Record<string, *>>>} The answers by place and route.
			 */
			const takeOwn = async (name) => {
				const out = {};
				for (const place of PLACES) {
					out[place] = {};
					for (const how of ROUTES) {
						out[place][how] = await withSuppressedSlothletErrorOutput(() => {
							if (place === "outside") return api.guest.probe.ownRoute(name, how);
							if (place === "leafRun") return api.guest.probe.ownRouteInRun(name, how);
							return api.slothlet.context.scope({ context: {}, isolation: place, fn: () => api.guest.probe.ownRoute(name, how) });
						});
					}
				}
				return out;
			};

			/**
			 * Call one of the guest's functions at each place.
			 * @param {string} fn - The function's name.
			 * @param {Array<*>} args - Its arguments.
			 * @param {string[]} [places] - The places.
			 * @returns {Promise<Record<string, *>>} The answers by place.
			 */
			const at = async (fn, args, places = PLACES) => {
				const out = {};
				for (const place of places) {
					out[place] = await withSuppressedSlothletErrorOutput(() => {
						if (place === "outside") return api.guest.probe[fn](...args);
						if (place === "leafRun") return api.guest.probe.inRun(fn, ...args);
						return api.slothlet.context.scope({ context: {}, isolation: place, fn: () => api.guest.probe[fn](...args) });
					});
				}
				return out;
			};

			/**
			 * Boot the fixture under each mode in turn and take what `fn` answers there.
			 * @param {Record<string, object>} modes - The permissions config of each mode, without the attribution.
			 * @param {function(): Promise<*>} fn - What to take.
			 * @param {boolean} [register=true] - Whether the registrar registers its listeners.
			 * @returns {Promise<Record<string, *>>} The answers by mode.
			 */
			const eachMode = async (modes, fn, register = true) => {
				const out = {};
				for (const [mode, permissions] of Object.entries(modes)) {
					await boot(permissions, register);
					out[mode] = await fn();
					await api.registrar.reg.clear();
					await api.slothlet.shutdown();
					api = undefined;
				}
				return out;
			};

			/**
			 * Add two more listeners than the limit allows at each place, counting the warnings about too many listeners.
			 * @param {string} name - Which emitter.
			 * @param {string} how - `proto` or `mixed`.
			 * @param {number} limit - The most listeners allowed.
			 * @returns {Promise<Record<string, {added: *, warned: number}>>} The answers by place.
			 */
			const overMaxAt = async (name, how, limit) => {
				const answers = {};
				for (const place of PLACES) {
					let warned = 0;
					const emitWarning = process.emitWarning;
					process.emitWarning = (warning, ...rest) => {
						if (warning?.name === "MaxListenersExceededWarning") warned++;
						else Reflect.apply(emitWarning, process, [warning, ...rest]);
					};
					try {
						answers[place] = { added: (await at("overMax", [name, how, limit], [place]))[place], warned };
					} finally {
						process.emitWarning = emitWarning;
					}
				}
				return answers;
			};

			it.each(NODE_SHAPES)("a module's own once listener is read through the table as the once wrapper running it: %s", async (name) => {
				const out = await eachMode(MODES, () => at("ownOnce", [name]));
				expect(out).toEqual(allModes(everyPlace({ wrapped: true, listener: true, rawListener: true, result: "own" })));
			});

			it.each(NODE_SHAPES)("a module's own listener comes back as itself by every route under every mode: %s", async (name) => {
				const out = await eachMode(MODES, () => takeOwn(name));
				expect(out).toEqual(allModes(ownAnswers()));
			});

			it.each(NODE_SHAPES)("a listener a module adds and takes off is gone, in runs and out, under every mode: %s", async (name) => {
				const out = await eachMode(MODES, () => at("onOff", [name]));
				expect(out).toEqual(allModes(everyPlace(0)));
			});

			it.each(NODE_SHAPES)("Node's own methods run on the node take off the listener they added, under every mode: %s", async (name) => {
				const out = await eachMode(MODES, () => at("protoRemove", [name]));
				// A module refused writes where the emitter is is refused the writes Node's own methods make through the node.
				expect(out).toEqual({ ...allModes(everyPlace(0)), denyWrite: writeRefused(name) ? everyPlace(REFUSED_WRITE) : everyPlace(0) });
			});

			it.each(NODE_SHAPES.flatMap((name) => CAPTURES.map((how) => [name, how])))(
				"what Node stores in a table a module put a setter of its own on is held for that module: %s by %s",
				async (name, how) => {
					const out = await eachMode(
						MODES,
						async () => {
							const answers = {};
							for (const place of PLACES) {
								const installed = (await at("capture", [name, how], [place]))[place];
								await api.registrar.reg.register();
								answers[place] = { installed, ran: (await at("runCaptured", [], [place]))[place] };
								await api.registrar.reg.clear();
							}
							return answers;
						},
						false
					);
					const held = everyPlace({ installed: "installed", ran: REFUSED_CALL });
					const plain = everyPlace({ installed: "installed", ran: "secret" });
					// A module refused writes where the emitter is is refused the change to the table, and sees nothing.
					const refused = everyPlace({ installed: "PERMISSION_DENIED", ran: "undefined" });
					expect(out).toEqual({ deny: held, denyWrite: writeRefused(name) ? refused : held, allow: plain, off: plain, disabled: plain });
				}
			);

			it.each(NODE_SHAPES)("a getter a module puts on the table runs with a table held for that module: %s", async (name) => {
				const out = await eachMode(MODES, async () => {
					const answers = {};
					for (const place of PLACES) {
						const installed = (await at("capture", [name, "getter"], [place]))[place];
						answers[place] = { installed, ran: (await at("runCaptured", [], [place]))[place] };
					}
					return answers;
				});
				const held = everyPlace({ installed: "installed", ran: REFUSED_CALL });
				const plain = everyPlace({ installed: "installed", ran: "secret" });
				const refused = everyPlace({ installed: "PERMISSION_DENIED", ran: "undefined" });
				expect(out).toEqual({ deny: held, denyWrite: writeRefused(name) ? refused : held, allow: plain, off: plain, disabled: plain });
			});

			it.each(NODE_SHAPES.flatMap((name) => ["proto", "mixed"].flatMap((how) => [2, 3].map((limit) => [name, how, limit]))))(
				"too many listeners added through the node warn once, as without slothlet: %s by %s at a limit of %s",
				async (name, how, limit) => {
					const out = await eachMode(MODES, () => overMaxAt(name, how, limit));
					expect(out).toEqual({
						...allModes(everyPlace({ added: "added", warned: 1 })),
						denyWrite: everyPlace(writeRefused(name) ? { added: REFUSED_WRITE, warned: 0 } : { added: "added", warned: 1 })
					});
				}
			);

			it.each(NODE_SHAPES.flatMap((name) => ["proto", "mixed"].map((how) => [name, how])))(
				"too many listeners added through the node at a limit of 1 warn twice while a module's list is stored as a copy: %s by %s",
				async (name, how) => {
					const out = await eachMode(MODES, () => overMaxAt(name, how, 1));
					// Node marks the list it built itself as warned, and the table holds a copy of that list, so the next listener
					// warns again; off or disabled the list is stored as it is and warns once, as without slothlet.
					const twice = everyPlace({ added: "added", warned: 2 });
					expect(out).toEqual({
						deny: twice,
						denyWrite: writeRefused(name) ? everyPlace({ added: REFUSED_WRITE, warned: 0 }) : twice,
						allow: twice,
						off: everyPlace({ added: "added", warned: 1 }),
						disabled: everyPlace({ added: "added", warned: 1 })
					});
				}
			);

			it.each(NODE_SHAPES.flatMap((name) => COPY_VIAS.map((via) => [name, via])))(
				"a list a module copies onto the table keeps the stand-in it holds: %s by %s",
				async (name, via) => {
					const out = await eachMode(MODES, () => at("copyInto", [name, via, "copy"]));
					const held = everyPlace({ mine: REFUSED_CALL, back: REFUSED_CALL });
					const plain = everyPlace({ mine: "secret", back: "secret" });
					expect(out).toEqual({
						deny: held,
						denyWrite: writeRefused(name) ? everyPlace(REFUSED_WRITE) : held,
						allow: plain,
						off: plain,
						disabled: plain
					});
				}
			);

			it.each(NODE_SHAPES.flatMap((name) => COPY_VIAS.map((via) => [name, via])))(
				"a list a module copies onto the table never takes a listener registered later: %s by %s",
				async (name, via) => {
					const out = await eachMode(
						MODES,
						async () => {
							const answers = {};
							for (const place of PLACES) {
								const planted = (await at("copyInto", [name, via, "plant"], [place]))[place];
								await api.registrar.reg.register("late");
								answers[place] = { planted, ran: (await at("runPlanted", [], [place]))[place] };
								await api.registrar.reg.clear();
							}
							return answers;
						},
						false
					);
					// With the permission system on the table holds a copy of the module's list; off or disabled it holds the
					// module's list itself, as without slothlet.
					const kept = everyPlace({ planted: "planted", ran: "absent" });
					const live = everyPlace({ planted: "planted", ran: "secret" });
					expect(out).toEqual({
						deny: kept,
						denyWrite: writeRefused(name) ? everyPlace({ planted: REFUSED_WRITE, ran: "absent" }) : kept,
						allow: kept,
						off: live,
						disabled: live
					});
				}
			);

			it.each(NODE_SHAPES)("a list a module writes into the table keeps its data members: %s", async (name) => {
				const out = await eachMode(MODES, () => at("taggedList", [name]));
				const copied = everyPlace({ tag: "tagged", getter: false });
				const plain = everyPlace({ tag: "tagged", getter: true });
				expect(out).toEqual({
					deny: copied,
					denyWrite: writeRefused(name) ? everyPlace(REFUSED_WRITE) : copied,
					allow: copied,
					off: plain,
					disabled: plain
				});
			});

			it.each(
				NODE_SHAPES.flatMap((name) => [
					[name, "set"],
					[name, "define"]
				])
			)("a table a module puts in place of the emitter's reaches the emitter under every mode: %s by %s", async (name, how) => {
				const out = await eachMode(
					{ allow: MODES.allow, off: MODES.off, disabled: MODES.disabled },
					async () => {
						const answers = {};
						for (const place of PLACES) {
							const replaced = (await at("replaceTable", [name, how], [place]))[place];
							const mark = EMITTERS[name](api)._events.mark;
							await api.registrar.reg.register();
							answers[place] = { replaced, mark, kept: (await at("runKept", ["mine"], [place]))[place] };
							await api.registrar.reg.clear();
						}
						return answers;
					},
					false
				);
				// With the permission system on the table is stored as a copy of its data members; off or disabled, the module's
				// table is the emitter's, as without slothlet.
				expect(out).toEqual({
					allow: everyPlace({ replaced: "replaced", mark: "mine", kept: "untouched" }),
					off: everyPlace({ replaced: "replaced", mark: "mine", kept: "secret" }),
					disabled: everyPlace({ replaced: "replaced", mark: "mine", kept: "secret" })
				});
			});
		}
	);
}
