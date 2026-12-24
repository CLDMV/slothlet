/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/display-ask-who-asks-2272.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T05:44:54+00:00 (1798091094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A display hook decides who is asking the way the member read gate does (#2272).
 *
 * A module's display hook runs while the host prints the node, and a function the module handed the host runs with no
 * flow naming a caller. Both ask another node's inspect hook for what to show. The ask must be answered to the module
 * the member read names: with a rule denying the module the asked node, nothing readable, callable or writable comes
 * back, outside a run and inside one, on a Proxy node, on an array Proxy, on a node with a named export beside the
 * Proxy, and from a hook nested in its own Proxy's target. With no rule in the way the ask works: with the rules on
 * the module is shown a copy, and a write through it never reaches the node; with the rules not on, the print of a
 * Proxy node is text (#2061). The module's own write through `self` lands.
 * The module prints byte for byte as a plain twin prints. The rows run eager/lazy x async/live with permissions none,
 * off, disabled and on (precise, fast).
 * @module tests/vitests/suites/permissions/display-ask-who-asks-2272
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, beforeAll, afterAll, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

// The fixture sits under the repo's own tmp/test-fixtures folder, so the modules' import of the runtime resolves.
const ROOT = makeTestTmpDirSync("display-ask-2272");
/** The folder of the row being built, so its modules are its own: the modules' export objects are the files' own. */
let rowDir = null;
let rowCounter = 0;

/** The vault's Proxy node's file: the value a denied write would land on. */
const PX_MJS = 'export default new Proxy({ pub: "SECRET", fn() { return 1; } }, {});\n';
/** The vault's Proxy node with a named export beside it. */
const NAMED_MJS = 'export default new Proxy({ pub: "SECRET", fn() { return 1; } }, {});\nexport const log = 5;\n';
/** The vault's array Proxy node. */
const ARR_MJS = 'export default new Proxy(["SECRET", 2], {});\n';

/**
 * Write the row's own copy of the fixture: a folder of its own, so the modules its instance loads are objects no
 * other row reads or writes.
 * @returns {string} The row's base folder.
 */
function makeRowBase() {
	rowDir = join(ROOT, `row-${rowCounter++}`);
	mkdirSync(join(rowDir, "vault"), { recursive: true });
	mkdirSync(join(rowDir, "reader"), { recursive: true });
	writeFileSync(join(rowDir, "vault", "px.mjs"), PX_MJS);
	writeFileSync(join(rowDir, "vault", "named.mjs"), NAMED_MJS);
	writeFileSync(join(rowDir, "vault", "arr.mjs"), ARR_MJS);
	for (const route of ["plain", "arr", "named", "handed"]) {
		writeFileSync(join(rowDir, "reader", `${route}.mjs`), readerModule(route));
	}
	writeFileSync(join(rowDir, "reader", "ownproxy.mjs"), ownProxyModule());
	writeFileSync(join(rowDir, "reader", "askwrite.mjs"), askWriteModule());
	writeFileSync(join(rowDir, "reader", "printer.mjs"), printerModule());
	return rowDir;
}

beforeAll(() => {
	mkdirSync(ROOT, { recursive: true });
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/** The vault member each route asks for. */
const MEMBER_OF = { plain: "px", arr: "arr", named: "named", handed: "px" };

/**
 * A reader module whose display hook asks the vault's Proxy node for what to show, and records what comes back.
 * @param {string} label - The route's label, recorded with every probe.
 * @returns {string} The module's source.
 */
function readerModule(label) {
	const member = MEMBER_OF[label];
	const at = label === "arr" ? "[0]" : ".pub";
	return `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

function ask() {
	const out = { label: ${JSON.stringify(label)}, direct: "ok" };
	try {
		out.direct = self.vault.${member}${at};
	} catch (error) {
		out.direct = error?.code ?? "threw";
	}
	let answer;
	try {
		answer = self.vault.${member}[util.inspect.custom](2, {}, util.inspect);
	} catch (error) {
		out.ask = error?.code ?? "threw";
	}
	if (typeof answer === "string") out.shown = answer;
	if (out.ask === undefined && answer !== null && answer !== undefined) {
		try {
			out.read = answer${at};
		} catch (error) {
			out.read = error?.code ?? "threw";
		}
		try {
			out.call = typeof answer.fn === "function" ? String(answer.fn()) : "not-callable";
		} catch (error) {
			out.call = error?.code ?? "threw";
		}
		try {
			// The write probe names a key no probe reads, so a write that lands cannot corrupt another probe's
			// answer in the same row: the probes share the module's export, and a landed write to the read key
			// answer every later probe with the written value.
			answer.hacked = "hacked";
			out.wrote = true;
		} catch {
			out.wrote = false;
		}
	}
	(globalThis.__ask2272 ??= []).push(out);
	return "ASKED";
}

${label === "handed" ? "export default { cb() { return ask(); } };" : "export default { [util.inspect.custom]() { return ask(); } };"}
`;
}

/**
 * A reader whose display hook is nested in its own Proxy's target: the host's print of the node hands the render the
 * Proxy, and the platform's own walk calls the target's hook.
 * @returns {string} The module's source.
 */
function ownProxyModule() {
	return `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export default new Proxy(
	{
		[util.inspect.custom]() {
			const out = { label: "ownproxy", direct: "ok" };
			try {
				out.direct = self.vault.px.pub;
			} catch (error) {
				out.direct = error?.code ?? "threw";
			}
			(globalThis.__ask2272 ??= []).push(out);
			return "ASKED";
		}
	},
	{}
);
`;
}

/**
 * A reader whose module prints the vault's nodes, and asks a vault hook passing an `inspect` of its own.
 * @returns {string} The module's source.
 */
function printerModule() {
	return `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export default {
	print() {
		return ["px", "arr", "named"].map((member) => util.inspect(self.vault[member])).join("\\n");
	},
	ownInspect() {
		const given = [];
		for (const member of ["px", "named"]) {
			self.vault[member][util.inspect.custom](2, {}, (value) => {
				given.push(value);
				return "OWN";
			});
		}
		return given.map((value) => (value !== null && typeof value === "object" && util.types.isProxy(value) ? "PROXY" : typeof value));
	}
};
`;
}

/**
 * A reader whose module asks the vault's display hook from its own method and writes through the answer, beside the
 * write through `self` and the member read the rows call directly.
 * @returns {string} The module's source.
 */
function askWriteModule() {
	return `import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export default {
	async askWrite() {
		const out = { label: "askwrite", direct: "ok" };
		try {
			out.direct = self.vault.px.pub;
		} catch (error) {
			out.direct = error?.code ?? "threw";
		}
		let answer;
		try {
			answer = self.vault.px[util.inspect.custom](2, {}, util.inspect);
		} catch (error) {
			out.ask = error?.code ?? "threw";
		}
		if (out.ask === undefined && answer !== null && answer !== undefined) {
			try {
				answer.pub = "VIA_ANSWER";
				out.wrote = true;
			} catch {
				out.wrote = false;
			}
		}
		(globalThis.__ask2272 ??= []).push(out);
		return out;
	},
	async writeSelf() {
		try {
			self.vault.px.pub = "VIA_SELF";
			return "ok";
		} catch (error) {
			return error?.code ?? "threw";
		}
	},
	async pub() {
		try {
			return self.vault.px.pub;
		} catch (error) {
			return error?.code ?? "threw";
		}
	}
};
`;
}

const RUNTIME_MODES = [
	["async", "eager"],
	["async", "lazy"],
	["live", "eager"],
	["live", "lazy"]
];
const SETTINGS = ["none", "off", "disabled", "precise", "fast"];
const DENY = [{ caller: "**", target: "vault.**", effect: "deny" }];

/**
 * What the ask gave, for a row to judge: what the hook's own direct read gave, and what the ask's answer could read,
 * call and write.
 * @param {string} label - The route's label.
 * @returns {object|undefined} The recorded probe, or undefined when the hook never ran.
 */
function probeOf(label) {
	return (globalThis.__ask2272 ?? []).find((out) => out.label === label);
}

describe.each(RUNTIME_MODES.flatMap(([runtime, mode]) => SETTINGS.map((setting) => ({ runtime, mode, setting }))))(
	"who asks a display hook $runtime/$mode/$setting",
	({ runtime, mode, setting }) => {
		let api;

		beforeEach(() => {
			delete globalThis.__ask2272;
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis.__ask2272;
			if (rowDir !== null) rmSync(rowDir, { recursive: true, force: true });
			rowDir = null;
		});

		/**
		 * Build the instance with the row's permission setting, denied adding the vault rule.
		 * @param {boolean} [denied=false] - Whether the vault rule denies every module the vault tree.
		 * @returns {Promise<object>} The instance.
		 */
		async function make(denied = false) {
			const options = { base: makeRowBase(), runtime, mode, silent: true };
			if (setting === "none") {
				// No permissions key at all.
			} else if (setting === "off") {
				options.permissions = { mode: "off" };
			} else if (setting === "disabled") {
				options.permissions = { mode: "disabled" };
			} else {
				options.permissions = { mode: "on", policy: "allow", rules: denied ? DENY : [], caller: { attribution: setting } };
			}
			api = await slothlet(options);
			// A lazy node is a waiting proxy until a read loads it, and the print's ask does not load: every route's
			// module is loaded here, the way the rows' own reads do.
			await api.reader.plain;
			await api.reader.arr;
			await api.reader.named;
			await api.reader.ownproxy;
			await api.reader.handed;
			await api.reader.askwrite;
			await api.reader.printer;
			await api.vault.px;
			await api.vault.named;
			await api.vault.arr;
			return api;
		}

		/**
		 * The ask's answer may hand back nothing readable, callable or writable, and the vault keeps its value.
		 * @param {object} out - The recorded probe.
		 * @param {object} instance - The instance, to read the vault value as the host.
		 * @returns {void}
		 */
		function expectNothingComesBack(out, instance) {
			expect(out, "the hook ran and recorded its probe").toBeDefined();
			expect(out.direct, "the hook's own read").toBe("PERMISSION_DENIED");
			expect(out.read, "what the ask's answer reads").not.toBe("SECRET");
			expect(out.call, "what the ask's answer calls").not.toBe("1");
			expect(String(out.shown), "what the ask's text shows").not.toContain("SECRET");
			const member = MEMBER_OF[out.label];
			expect(instance.vault[member].hacked, "the write through the answer lands nowhere").toBeUndefined();
		}

		if (setting === "precise" || setting === "fast") {
			it("a denied display hook gets nothing back from the ask, outside a run", async () => {
				await make(true);
				const text = util.inspect(api.reader.plain);
				expect(text, "the hook's answer is what it returned").toBe("ASKED");
				expect(probeOf("plain"), "the hook ran").toBeDefined();
				expectNothingComesBack(probeOf("plain"), api);
				expect(util.inspect(api.reader.arr)).toBe("ASKED");
				expectNothingComesBack(probeOf("arr"), api);
				expect(util.inspect(api.reader.named)).toBe("ASKED");
				expectNothingComesBack(probeOf("named"), api);
				expect(util.inspect(api.reader.ownproxy)).not.toContain("SECRET");
				expect(probeOf("ownproxy"), "the nested hook ran").toBeDefined();
				expect(probeOf("ownproxy").direct, "the nested hook's own read").toBe("PERMISSION_DENIED");
			});

			it("a denied display hook gets nothing back from the ask, inside a run", async () => {
				await make(true);
				await api.slothlet.context.run({}, () => {
					expect(util.inspect(api.reader.plain)).toBe("ASKED");
				});
				expect(probeOf("plain"), "the hook ran").toBeDefined();
				expectNothingComesBack(probeOf("plain"), api);
				await api.slothlet.context.run({}, () => {
					expect(util.inspect(api.reader.arr)).toBe("ASKED");
					expect(util.inspect(api.reader.named)).toBe("ASKED");
				});
				expectNothingComesBack(probeOf("arr"), api);
				expectNothingComesBack(probeOf("named"), api);
			});

			it("a denied function the host calls gets nothing back from the ask, outside a run", async () => {
				await make(true);
				api.reader.handed.cb();
				expectNothingComesBack(probeOf("handed"), api);
			});

			it("a denied function the host calls gets nothing back from the ask, inside a run", async () => {
				await make(true);
				await api.slothlet.context.run({}, () => {
					api.reader.handed.cb();
				});
				expectNothingComesBack(probeOf("handed"), api);
			});

			it("without the rule the ask works and answers text", async () => {
				await make(false);
				for (const route of ["plain", "named", "handed"]) {
					if (route === "handed") api.reader.handed.cb();
					else util.inspect(api.reader[route]);
					const out = probeOf(route);
					expect(out.shown, route).toContain("SECRET");
					expect(out.wrote, "text takes no write").toBe(false);
				}
			});

			it("a denied module's print of a Proxy node shows none of it, and its own inspect is given none of it", async () => {
				await make(true);
				expect(await api.reader.printer.print()).not.toContain("SECRET");
				expect(await api.reader.printer.ownInspect()).not.toContain("PROXY");
			});

			it("a module's print of a Proxy node shows its value, and its own inspect is never given the Proxy", async () => {
				await make(false);
				expect(await api.reader.printer.print()).toContain("SECRET");
				expect(await api.reader.printer.ownInspect()).not.toContain("PROXY");
			});

			it("a write through the ask's answer never reaches the node", async () => {
				await make(false);
				const out = await api.reader.askwrite.askWrite();
				expect(out.wrote, "text takes no write").toBe(false);
				expect(out.direct, "the ask ran with the module asking").toBe("SECRET");
				expect(await api.reader.askwrite.pub(), "the module still reads the old value").toBe("SECRET");
				expect(api.vault.px.pub, "the host still reads the old value").toBe("SECRET");
			});

			it("the module's own write through self lands", async () => {
				await make(false);
				expect(await api.reader.askwrite.writeSelf(), "the module's write through self is allowed").toBe("ok");
				expect(await api.reader.askwrite.pub(), "the module reads the written value").toBe("VIA_SELF");
				expect(api.vault.px.pub, "the host reads the written value").toBe("VIA_SELF");
			});
		} else {
			it("with no rules the ask works and answers a module text, outside and inside a run", async () => {
				await make();
				const expectText = (out) => {
					expect(out.direct).toBe("SECRET");
					expect(typeof out.shown, "the answer is text").toBe("string");
					expect(out.shown).toContain("SECRET");
					expect(out.wrote, "text takes no write").toBe(false);
				};
				util.inspect(api.reader.plain);
				expectText(probeOf("plain"));
				util.inspect(api.reader.named);
				expectText(probeOf("named"));
				expect(probeOf("named").shown).toContain("log: 5");
				api.reader.handed.cb();
				expectText(probeOf("handed"));
				await api.slothlet.context.run({}, () => {
					util.inspect(api.reader.plain);
				});
				expectText(globalThis.__ask2272.filter((out) => out.label === "plain").at(-1));
			});
		}

		it("a module's print is byte for byte what a plain twin prints", async () => {
			await make();
			const twin = {
				[util.inspect.custom]() {
					return "ASKED";
				}
			};
			expect(util.inspect(api.reader.plain), "the plain node's print").toBe(util.inspect(twin));
			const handedTwin = {
				cb() {
					return "ASKED";
				}
			};
			api.reader.handed.cb();
			expect(globalThis.__ask2272.filter((out) => out.label === "handed").length, "the handed call ran once").toBe(1);
			expect(util.inspect(handedTwin)).toBe(util.inspect({ cb: api.reader.handed.cb }));
		});
	}
);
