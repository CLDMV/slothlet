/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/folder-define-plain-js.test.vitest.mjs
 *	@Date: 2026-12-12T02:15:00-08:00 (1797070500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:51:13-08:00 (1797076273)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Property definitions on a folder node answer what the same steps on a plain object answer (#1266).
 *
 * @description
 * The issue's two cases, the comment's receiver case, and the one that still threw on next — an accessor define
 * whose descriptor leaves `configurable` out (so it defaults to false). The engine compares the definition the
 * caller asked for against the proxy target after the trap ran, and the target was planted with the accessor the
 * node adopted — another function — so the engine refused the definition as incompatible, where the plain object
 * takes it. Every row runs the same steps on a plain object beside the folder and compares the answers: the
 * descriptor the member reports, the receiver a getter runs with (direct, `Reflect.get` with another receiver,
 * and through a child object), and what a later definition or deletion of the non-configurable member does.
 * @module tests/vitests/suites/proxies/folder-define-plain-js
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * A fresh instance base: a folder with one file, so the api holds a folder node at `ns`.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "one.mjs"), "export const one = 1;\n", "utf8");
	return dir;
}

describe.each(getMatrixConfigs({}))("property definitions on a folder node (#1266) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;
	/** @type {object|undefined} The plain object the same steps run on. */
	let plain;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "folder-define-plain-js", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
		await api.ns;
		plain = {};
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a partial data define that includes configurable: false takes the member, as the plain object does", () => {
		Object.defineProperty(plain, "neu", { configurable: false });
		Object.defineProperty(api.ns, "neu", { configurable: false });
		const plainDesc = Object.getOwnPropertyDescriptor(plain, "neu");
		const nodeDesc = Object.getOwnPropertyDescriptor(api.ns, "neu");
		expect(nodeDesc).toEqual(plainDesc);
		expect(nodeDesc).toEqual({ value: undefined, writable: false, enumerable: false, configurable: false });
	});

	it("a member defined writable: false reports writable: false after a seal, as the plain object does", () => {
		Object.defineProperty(plain, "w", { value: 1, writable: false });
		Object.seal(plain);
		Object.defineProperty(api.ns, "w", { value: 1, writable: false });
		Object.seal(api.ns);
		const plainDesc = Object.getOwnPropertyDescriptor(plain, "w");
		const nodeDesc = Object.getOwnPropertyDescriptor(api.ns, "w");
		expect(nodeDesc).toEqual(plainDesc);
		expect(nodeDesc.writable).toBe(false);
	});

	it("an accessor the descriptor leaves configurable out of takes the member, as the plain object does", () => {
		const plainAnswer = (() => {
			try {
				Object.defineProperty(plain, "e", {
					get() {
						return "plain-e";
					}
				});
				return "ok";
			} catch (error) {
				return `throws: ${error.constructor.name}`;
			}
		})();
		const nodeAnswer = (() => {
			try {
				Object.defineProperty(api.ns, "e", {
					get() {
						return "node-e";
					}
				});
				return "ok";
			} catch (error) {
				return `throws: ${error.constructor.name}`;
			}
		})();
		expect(nodeAnswer).toBe(plainAnswer);
		expect(nodeAnswer).toBe("ok");
		const plainDesc = Object.getOwnPropertyDescriptor(plain, "e");
		const nodeDesc = Object.getOwnPropertyDescriptor(api.ns, "e");
		expect(typeof nodeDesc?.get).toBe("function");
		expect(nodeDesc.configurable).toBe(plainDesc.configurable);
		expect(nodeDesc.enumerable).toBe(plainDesc.enumerable);
		expect(nodeDesc.enumerable).toBe(false);
		expect(nodeDesc.configurable).toBe(false);
		expect(api.ns.e).toBe("node-e");
	});

	it("an accessor defined with configurable: false takes the member, as the plain object does", () => {
		const define = () =>
			Object.defineProperty(plain, "f", {
				get() {
					return "plain-f";
				},
				configurable: false
			});
		expect(define).not.toThrow();
		expect(() =>
			Object.defineProperty(api.ns, "f", {
				get() {
					return "node-f";
				},
				configurable: false
			})
		).not.toThrow();
		const plainDesc = Object.getOwnPropertyDescriptor(plain, "f");
		const nodeDesc = Object.getOwnPropertyDescriptor(api.ns, "f");
		expect(nodeDesc.configurable).toBe(plainDesc.configurable);
		expect(nodeDesc.configurable).toBe(false);
		expect(api.ns.f).toBe("node-f");
	});

	it("an accessor runs with the receiver the read gives, as the plain object answers it", () => {
		const R = { marker: "R" };
		/** @type {object|undefined} The child object the plain getter is read through. */
		let plainChild;
		/** @type {object|undefined} The child object the node's getter is read through. */
		let nodeChild;
		Object.defineProperty(plain, "g", {
			get() {
				return this === R ? "R" : this === plain ? "plain" : this === plainChild ? "plain-child" : "other";
			}
		});
		Object.defineProperty(api.ns, "g", {
			get() {
				return this === R ? "R" : this === api.ns ? "ns" : this === nodeChild ? "node-child" : "other";
			}
		});
		expect(api.ns.g).toBe("ns");
		expect(plain.g).toBe("plain");
		expect(Reflect.get(api.ns, "g", R)).toBe("R");
		expect(Reflect.get(plain, "g", R)).toBe("R");
		plainChild = Object.create(plain);
		nodeChild = Object.create(api.ns);
		expect(nodeChild.g).toBe("node-child");
		expect(plainChild.g).toBe("plain-child");
	});

	it("a later definition of the non-configurable accessor is refused, as the plain object refuses it", () => {
		Object.defineProperty(plain, "h", {
			get() {
				return "plain-h";
			}
		});
		Object.defineProperty(api.ns, "h", {
			get() {
				return "node-h";
			}
		});
		const plainAgain = () =>
			Object.defineProperty(plain, "h", {
				get() {
					return "plain-h2";
				}
			});
		const nodeAgain = () =>
			Object.defineProperty(api.ns, "h", {
				get() {
					return "node-h2";
				}
			});
		expect(plainAgain).toThrow(TypeError);
		expect(nodeAgain).toThrow(TypeError);
	});

	it("deleting the non-configurable accessor is refused, as the plain object refuses it", () => {
		Object.defineProperty(plain, "i", {
			get() {
				return "plain-i";
			}
		});
		Object.defineProperty(api.ns, "i", {
			get() {
				return "node-i";
			}
		});
		expect(() => {
			"use strict";
			delete plain.i;
		}).toThrow(TypeError);
		expect(() => {
			"use strict";
			delete api.ns.i;
		}).toThrow(TypeError);
	});
});
