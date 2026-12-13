/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/mod/act.mjs
 *	@Date: 2026-12-13T01:05:50-08:00 (1797152750)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T06:45:07-08:00 (1797173107)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (action) => {
	try {
		action();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/** Deletes a member of `data.obj`. */
export const del = (member) =>
	attempt(() => {
		delete self.data.obj[member];
	});

/** Replaces `data.obj` or `inst` wholesale. */
export const replace = (which, value) =>
	attempt(() => {
		if (which === "obj") self.data.obj = value;
		else self.data.inst = value;
	});

/** Writes or defines a member of `data.config`. */
export const writeConfig = (how) =>
	attempt(() => {
		if (how === "assign") self.data.config.a = 2;
		else Object.defineProperty(self.data.config, "a", { value: 3, writable: true, enumerable: true, configurable: true });
	});

/** Takes `sx`'s set half from `data.obj`'s description, to hand on. */
export const setHalf = () => {
	const descriptor = Object.getOwnPropertyDescriptor(self.data.obj, "sx");
	if (!descriptor || typeof descriptor.set !== "function") throw new Error("no set half");
	return descriptor.set;
};

/** Runs the set half the description of `data.obj.sx` held, on the node. */
export const takeSet = () => attempt(() => setHalf().call(self.data.obj, 5));

/** Reads the accessor through `self`, as the module that owns it. */
export const readSx = () => {
	try {
		return self.data.obj.sx;
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/** The kinds of the halves the description of `data.obj.sx` holds the module. */
export const describedHalves = () => {
	const descriptor = Object.getOwnPropertyDescriptor(self.data.obj, "sx");
	if (!descriptor) return [];
	return [typeof descriptor.get, typeof descriptor.set];
};
