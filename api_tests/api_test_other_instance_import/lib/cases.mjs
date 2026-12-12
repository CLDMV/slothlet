/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/lib/cases.mjs
 *	@Date: 2026-12-07T04:48:54-08:00 (1796647734)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:00:16-08:00 (1796648416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The cases of the fixture, run against one pair of instances: a file of the first instance imports the
 * second instance's lib file by a URL naming the second instance, from an ES module and from a CommonJS file; the root
 * module imports the lib file of a module mounted into the same instance; and a file imports by a URL naming its own
 * instance.
 * @module api_tests/api_test_other_instance_import/lib/cases
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** The fixture's folder. */
export const FIXTURE = path.join(here, "..");

/**
 * A lib file's URL, naming an instance.
 * @param {string} file - The file, relative to the fixture.
 * @param {string} instanceID - The instance the URL names.
 * @returns {string} The URL.
 */
export const namedURL = (file, instanceID) => `${pathToFileURL(path.join(FIXTURE, file)).href}?slothlet_instance=${instanceID}`;

/**
 * The code of the first error in a chain of causes that has one of `codes`, or of the error itself.
 * @param {*} error - What was thrown.
 * @param {string[]} codes - The codes looked for.
 * @returns {string} The code.
 */
export function codeOf(error, codes) {
	for (let at = error, depth = 0; at && depth < 10; at = at.cause, depth++) if (codes.includes(at.code)) return at.code;
	return error?.code ?? String(error?.message ?? error);
}

/**
 * The outcome of a call: its value, or the code of what it threw.
 * @param {function(): *} fn - The call.
 * @returns {Promise<{value?: *, code?: string}>} The outcome.
 */
export async function outcome(fn) {
	try {
		return { value: await fn() };
	} catch (error) {
		return {
			code: codeOf(error, ["MODULE_INSTANCE_IMPORT_REFUSED", "PERMISSION_CAPABILITY_REFUSED", "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING"])
		};
	}
}

/**
 * Run every case against two instances made by `make`.
 * @param {function(string): Promise<object>} make - Builds an instance from a base folder.
 * @returns {Promise<object>} Each case's outcome.
 */
export async function runCases(make) {
	// Each case reads the other instance's store at most once and writes it never, so `secondAfter` shows what reached it.
	const first = await make(path.join(FIXTURE, "first", "api"));
	const second = await make(path.join(FIXTURE, "second", "api"));
	try {
		await first.slothlet.api.add("mounted", path.join(FIXTURE, "mount", "api"));
		const firstID = await first.reach.id();
		const secondID = await second.keeper.id();
		const out = { distinct: firstID !== secondID };
		await second.keeper.store("second's own");
		const secondFile = namedURL("second/lib/store.mjs", secondID);
		out.esmRead = await outcome(() => first.reach.store(secondFile));
		out.esmWrite = await outcome(() => first.reach.store(secondFile, "written by first"));
		out.cjsWrite = await outcome(() => first.reachcjs.store(secondFile, "written by first's CommonJS file"));
		out.dataRead = await outcome(() => first.reach.viaData(secondFile));
		// The host compiles the same text first, so the engine names the host's file as the importer of the code the
		// instance's file compiles.
		new Function("url", "return import(url);");
		out.compiledRead = await outcome(() => first.reach.viaCompiled(secondFile));
		out.secondAfter = await second.keeper.store();
		// The root module's file imports the mounted module's lib file: the instance's one copy.
		out.sharedWrite = await outcome(() => first.shared.store("written by the root module"));
		out.mountedAfterShared = await first.mounted.keeper.store();
		// A URL naming the importer's own instance: that instance's copy.
		const ownFile = namedURL("mount/lib/store.mjs", firstID);
		out.ownWrite = await outcome(() => first.reach.store(ownFile, "written by URL"));
		out.cjsOwnWrite = await outcome(() => first.reachcjs.store(ownFile, "written by CommonJS URL"));
		out.mountedAfterOwn = await first.mounted.keeper.store();
		out.secondFinal = await second.keeper.store();
		return out;
	} finally {
		await first.shutdown();
		await second.shutdown();
	}
}
