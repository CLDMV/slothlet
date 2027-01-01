/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_exact_key_deny_deep/base1/api/other/other.mjs
 *	@Date: 2026-12-22T04:33:21-08:00 (1797942801)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:44-08:00 (1798825184)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A caller that reads a path of the instance through its own `self`.
 * @module api_tests/api_test_run_exact_key_deny/api/other
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a dotted path of the instance and answer the value, or the code of the error the read threw.
 * @param {string} dotted - The path.
 * @returns {*} The value, or the error code.
 */
export function read(dotted) {
	try {
		let at = self;
		for (const key of dotted.split(".")) at = at[key];
		return at;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Walk a dotted path of the instance through this module's own `self`.
 * @param {string} dotted - The path.
 * @returns {*} The value at the path.
 */
function walk(dotted) {
	let at = self;
	for (const key of dotted.split(".")) at = at[key];
	return at;
}

/**
 * List the member names of the object at a dotted path, or answer the code of the error the listing threw.
 * @param {string} dotted - The path.
 * @returns {string[]|string} The names, or the error code.
 */
export function list(dotted) {
	try {
		return Object.keys(walk(dotted));
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Serialise the object at a dotted path, or answer the code of the error the read threw.
 * @param {string} dotted - The path.
 * @returns {string} The JSON text, or the error code.
 */
export function json(dotted) {
	try {
		return JSON.stringify(walk(dotted));
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Write a value at a dotted path, and answer "ok" or the code of the error the write threw.
 * @param {string} dotted - The path.
 * @param {*} value - The value.
 * @returns {string} "ok", or the error code.
 */
export function write(dotted, value) {
	try {
		const names = dotted.split(".");
		const last = names.pop();
		walk(names.join("."))[last] = value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Define a data member at a dotted path, and answer "ok" or the code of the error the definition threw.
 * @param {string} dotted - The path.
 * @param {*} value - The value.
 * @returns {string} "ok", or the error code.
 */
export function define(dotted, value) {
	try {
		const names = dotted.split(".");
		const last = names.pop();
		Object.defineProperty(walk(names.join(".")), last, { value, enumerable: true, configurable: true, writable: true });
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Delete the member at a dotted path, and answer "ok" or the code of the error the deletion threw.
 * @param {string} dotted - The path.
 * @returns {string} "ok", or the error code.
 */
export function remove(dotted) {
	try {
		const names = dotted.split(".");
		const last = names.pop();
		return delete walk(names.join("."))[last] ? "ok" : "refused";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/** The object this module keeps. @type {object|undefined} */
let kept;

/**
 * Keep the object at a dotted path of the instance.
 * @param {string} dotted - The path.
 * @returns {string} The type of what is kept.
 */
export function keep(dotted) {
	kept = walk(dotted);
	return typeof kept;
}

/**
 * Read a dotted path below the kept object, and answer the value, or the code of the error the read threw.
 * @param {string} dotted - The path below the object.
 * @returns {*} The value, or the error code.
 */
export function keptRead(dotted) {
	try {
		let at = kept;
		for (const key of dotted.split(".")) at = at[key];
		return at;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * List the member names of the kept object in one order, or answer the code of the error the listing threw.
 * @returns {string[]|string} The names, or the error code.
 */
export function keptList() {
	try {
		return Object.keys(kept).sort();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Write a value at a dotted path below the kept object, and answer "ok" or the code of the error the write threw.
 * @param {string} dotted - The path below the object.
 * @param {*} value - The value.
 * @returns {string} "ok", or the error code.
 */
export function keptWrite(dotted, value) {
	try {
		const names = dotted.split(".");
		const last = names.pop();
		let at = kept;
		for (const key of names) at = at[key];
		at[last] = value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Delete the member at a dotted path below the kept object, and answer "ok" or the code of the error the deletion threw.
 * @param {string} dotted - The path below the object.
 * @returns {string} "ok", or the code of the error.
 */
export function keptRemove(dotted) {
	try {
		const names = dotted.split(".");
		const last = names.pop();
		let at = kept;
		for (const key of names) at = at[key];
		return delete at[last] ? "ok" : "refused";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
