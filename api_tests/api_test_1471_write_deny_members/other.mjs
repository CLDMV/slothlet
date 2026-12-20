/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1471_write_deny_members/other.mjs
 *	@Date: 2026-12-17T21:42:19-08:00 (1797572539)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:28:32-08:00 (1797629312)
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

/** Assigns a member of `config`. */
export const assign = () =>
	attempt(() => {
		self.owner.data.config.a = 2;
	});

/** Sets a member of `config` through Reflect. */
export const reflect = () =>
	attempt(() => {
		Reflect.set(self.owner.data.config, "a", 2);
	});

/** Assigns a member of a member of `config`. */
export const nested = () =>
	attempt(() => {
		self.owner.data.config.deep.b = 2;
	});

/** Defines a member of `config`. */
export const define = () =>
	attempt(() => {
		Object.defineProperty(self.owner.data.config, "a", { value: 3, writable: true, enumerable: true, configurable: true });
	});

/** Deletes a member of `config`. */
export const del = () =>
	attempt(() => {
		delete self.owner.data.config.a;
	});

/** Pushes onto `config`'s array member. */
export const push = () =>
	attempt(() => {
		self.owner.data.config.list.push(2);
	});

/** Sets an entry on `config`'s Map member. */
export const mapSet = () =>
	attempt(() => {
		self.owner.data.config.map.set("k", 2);
	});

/** Replaces `config` wholesale. */
export const replace = () =>
	attempt(() => {
		self.owner.data.config = {};
	});

/** Replaces `config` wholesale with `{ a: 5 }`. */
export const replaceConfigFive = () =>
	attempt(() => {
		self.owner.data.config = { a: 5 };
	});

/** Assigns a member of `settings` (its file's default export). */
export const assignSettings = () =>
	attempt(() => {
		self.owner.settings.a = 2;
	});

/** Assigns a member of a member of `settings`. */
export const assignSettingsDeep = () =>
	attempt(() => {
		self.owner.settings.deep.b = 2;
	});

/** Holds `config` across a turn, then assigns a member of it. */
export const holdAssign = async () => {
	const held = self.owner.data.config;
	await Promise.resolve();
	return attempt(() => {
		held.a = 2;
	});
};
