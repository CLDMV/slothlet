/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_class_view/maker/m.mjs
 *	@Date: 2026-12-01T00:42:38-08:00 (1796114558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:53:53-08:00 (1796115233)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Constructs a class of another module through `self`, and hands the instance to the file that defines it.
 * The `…On` function takes the class and the checks to use, so the same steps run on plain classes as the reference.
 * @module api_test_run_class_view.maker.m
 */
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
 * {@link accountAcrossOn} on the victim's class, read through `self`.
 * @returns {{seen: object, instance: object}} What was read, and the instance.
 */
export function account() {
	const v = self.victim.v;
	return accountAcrossOn(v.Account, { isAccount: v.isAccount, protoIsAccounts: v.protoIsAccounts, tagOf: v.tagOf, echo: v.echo });
}
