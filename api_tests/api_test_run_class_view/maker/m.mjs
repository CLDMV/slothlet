/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_class_view/maker/m.mjs
 *	@Date: 2026-12-01T00:42:38-08:00 (1796114558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:45:31-08:00 (1796118331)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Constructs a class of another module through `self`, and hands the instance to the file that defines it.
 * The `…On` function takes the class and the checks to use, so the same steps run on plain classes as the reference.
 * @module api_test_run_class_view.maker.m
 */
import { types } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a change and report its outcome.
 * @param {function(): *} change - The change.
 * @returns {string} `"done"`, or the error code it was refused with.
 */
function attempt(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Write a tag on another file's class prototype, construct the class, and hand the instance to that file.
 * @param {Function} Account - The class.
 * @param {{isAccount: function(*): boolean, protoIsAccounts: function(*): boolean, tagOf: function(*): *, echo: function(*): *}} checks -
 *   Checks made by the class's own file, and a function of that file handing the value back.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function accountAcrossOn(Account, checks) {
	const write = attempt(() => {
		Account.prototype.tag = "run";
	});
	const x = new Account();
	const back = checks.echo(x);
	const seen = {
		write,
		tag: x.tag,
		described: x.describe(),
		balance: x.balance(),
		instanceHere: x instanceof Account,
		instanceInDefiningFile: checks.isAccount(x),
		protoInDefiningFile: checks.protoIsAccounts(x),
		ownerReads: checks.tagOf(x),
		backIsSame: back === x,
		backInstanceHere: back instanceof Account,
		backProtoSame: Object.getPrototypeOf(back) === Object.getPrototypeOf(x)
	};
	return { seen, instance: x };
}

/**
 * Write a tag on another file's `#private` class prototype, construct the class, and hand the instance to that file.
 * @param {Function} Vault - The class.
 * @param {{isVault: function(*): boolean, echo: function(*): *}} checks - A check made by the class's own file, and a
 *   function of that file handing the value back.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function vaultAcrossOn(Vault, checks) {
	const write = attempt(() => {
		Vault.prototype.tag = "run";
	});
	const x = new Vault();
	const back = checks.echo(x);
	const seen = {
		write,
		tag: x.tag,
		reveal: x.reveal(),
		meIsSame: x.me() === x,
		n: x.n,
		instanceHere: x instanceof Vault,
		instanceInDefiningFile: checks.isVault(x),
		backIsSame: back === x,
		backReveal: back.reveal()
	};

	return { seen, instance: x };
}

/**
 * {@link vaultAcrossOn} on the victim's `#private` class, read through `self`.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function vault() {
	const v = self.victim.v;
	return vaultAcrossOn(v.Vault, { isVault: v.isVault, echo: v.echo });
}

/**
 * Construct the victim's `#private` class and report what its methods hand back: whether a method returning `this`
 * returns the object as held, and whether an object it holds privately (and that object's method) comes as a stand-in.
 * @returns {{meIsSame: boolean, box: boolean, boxMember: boolean}} What was handed back.
 */
export function handOut() {
	const x = new self.victim.v.Vault();
	const box = x.box();
	return { meIsSame: x.me() === x, box: types.isProxy(box), boxMember: types.isProxy(box.fn) };
}

/**
 * {@link accountAcrossOn} on the victim's class, read through `self`.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function account() {
	const v = self.victim.v;
	return accountAcrossOn(v.Account, { isAccount: v.isAccount, protoIsAccounts: v.protoIsAccounts, tagOf: v.tagOf, echo: v.echo });
}

/**
 * Read an `Account` made before the run, hand it to the class's own file, and write a public member on it.
 * @param {object} x - The instance.
 * @param {{isAccount: function(*): boolean, protoIsAccounts: function(*): boolean, echo: function(*): *}} checks -
 *   Checks made by the class's own file, and a function of that file handing the value back.
 * @returns {object} What was read.
 */
export function heldAccountOn(x, checks) {
	const back = checks.echo(x);
	const seen = {
		tag: x.tag,
		balance: x.balance(),
		instanceInDefiningFile: checks.isAccount(x),
		protoInDefiningFile: checks.protoIsAccounts(x),
		backIsSame: back === x
	};
	seen.write = attempt(() => {
		x.tag = "run";
	});
	seen.tagAfterWrite = x.tag;
	seen.described = x.describe();
	return seen;
}

/**
 * Read a `#private` `Vault` made before the run, hand it to the class's own file, and write a public member on it.
 * @param {object} x - The instance.
 * @param {{isVault: function(*): boolean, echo: function(*): *}} checks - A check made by the class's own file, and a
 *   function of that file handing the value back.
 * @returns {object} What was read.
 */
export function heldVaultOn(x, checks) {
	const back = checks.echo(x);
	const seen = {
		reveal: x.reveal(),
		meIsSame: x.me() === x,
		n: x.n,
		instanceInDefiningFile: checks.isVault(x),
		backIsSame: back === x,
		backReveal: back.reveal()
	};
	seen.write = attempt(() => {
		x.n = 5;
	});
	seen.nAfterWrite = x.n;
	seen.counted = x.count();
	seen.revealAfterWrite = x.reveal();
	return seen;
}

/**
 * Make an `Account` and a `Vault` of the victim's module and keep them on this module's tree.
 * @returns {string} `"done"`, or the error code the write was refused with.
 */
export function keep() {
	const v = self.victim.v;
	return attempt(() => {
		self.maker.box.held.madeAccount = new v.Account();
		self.maker.box.held.madeVault = new v.Vault();
	});
}

/**
 * {@link heldAccountOn} on the `Account` kept at `key`, read through `self`.
 * @param {string} key - The key it is kept at.
 * @returns {object} What was read.
 */
export function heldAccount(key) {
	const v = self.victim.v;
	return heldAccountOn(self.maker.box.held[key], { isAccount: v.isAccount, protoIsAccounts: v.protoIsAccounts, echo: v.echo });
}

/**
 * {@link heldVaultOn} on the `Vault` kept at `key`, read through `self`.
 * @param {string} key - The key it is kept at.
 * @returns {object} What was read.
 */
export function heldVault(key) {
	const v = self.victim.v;
	return heldVaultOn(self.maker.box.held[key], { isVault: v.isVault, echo: v.echo });
}

/**
 * What the methods of the `Vault` kept at `key` hand back: whether a method returning `this` returns the object as
 * held, and whether an object it holds privately (and that object's method) comes as a stand-in.
 * @param {string} key - The key it is kept at.
 * @returns {{meIsSame: boolean, box: boolean, boxMember: boolean}} What was handed back.
 */
export function handOutHeld(key) {
	const x = self.maker.box.held[key];
	const box = x.box();
	return { meIsSame: x.me() === x, box: types.isProxy(box), boxMember: types.isProxy(box.fn) };
}
