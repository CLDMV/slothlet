/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_class_view/victim/w.mjs
 *	@Date: 2026-11-30T20:42:28-08:00 (1796100148)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:46:15-08:00 (1796100375)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Writes a class prototype of its own module through `self`, then constructs the class and reads the instance. The
 * `…On` functions take the classes and the checks to use, so the same steps run on plain classes as the reference.
 * @module api_test_run_class_view.victim.w
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write a tag on the class's prototype, construct it, and read the instance.
 * @param {Function} Account - The class.
 * @param {{isAccount: function(*): boolean, protoIsAccounts: function(*): boolean, tagOf: function(*): *}} checks -
 *   Checks made by the class's own file.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function accountOn(Account, checks) {
	Account.prototype.tag = "run";
	const x = new Account();
	const seen = {
		tag: x.tag,
		described: x.describe(),
		balance: x.balance(),
		n: x.n,
		hasTag: "tag" in x,
		ownTag: Object.hasOwn(x, "tag"),
		instanceHere: x instanceof Account,
		instanceInDefiningFile: checks.isAccount(x),
		protoInDefiningFile: checks.protoIsAccounts(x),
		ownerReads: checks.tagOf(x)
	};
	x.n = 2;
	seen.nAfter = x.n;
	seen.describedAfterOwn = (() => {
		x.tag = "own";
		return x.describe();
	})();
	return { seen, instance: x };
}

/**
 * Write a tag on a `#private` class's prototype, construct it, and read the instance.
 * @param {Function} Vault - The class.
 * @param {function(*): boolean} isVault - The check made by the class's own file.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function vaultOn(Vault, isVault) {
	Vault.prototype.tag = "run";
	const x = new Vault();
	return {
		seen: {
			reveal: x.reveal(),
			tag: x.tag,
			n: x.n,
			instanceHere: x instanceof Vault,
			instanceInDefiningFile: isVault(x)
		},
		instance: x
	};
}

/**
 * {@link accountOn} on the module's class, read through `self`.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function account() {
	const v = self.victim.v;
	return accountOn(v.Account, { isAccount: v.isAccount, protoIsAccounts: v.protoIsAccounts, tagOf: v.tagOf });
}

/**
 * {@link vaultOn} on the module's `#private` class, read through `self`.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function vault() {
	return vaultOn(self.victim.v.Vault, self.victim.v.isVault);
}

/**
 * Whether the instance is an `Account` as this file reads the class through `self`.
 * @param {*} x - The instance.
 * @returns {boolean} The answer.
 */
export function isAccountHere(x) {
	return x instanceof self.victim.v.Account;
}

/**
 * The tag the class's prototype reads through `self`.
 * @returns {*} The tag.
 */
export function prototypeTag() {
	return self.victim.v.Account.prototype.tag;
}
