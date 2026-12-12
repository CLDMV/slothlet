/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/api/chain.mjs
 *	@Date: 2026-11-30T21:28:34-08:00 (1796102914)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:05-08:00 (1796106725)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Calls of another file through `self` (the same calls the plain twin makes, see ../lib/cases.mjs).
 * @module api_test_handled_promise_cases/chain
 */
import { self } from "@cldmv/slothlet/runtime";
import { chainOf } from "../lib/cases.mjs";

/** @returns {object} The calls, reaching the other files through `self`. */
const calls = () => chainOf(self);

export const returnsHandled = () => calls().returnsHandled();
export const returnsUnhandled = () => calls().returnsUnhandled();
export const handlesThenReturns = () => calls().handlesThenReturns();
export const catches = () => calls().catches();
export const awaits = () => calls().awaits();
export const dropsHandled = () => calls().dropsHandled();
export const dropsUnhandled = () => calls().dropsUnhandled();
export const dropsFreshHandled = () => calls().dropsFreshHandled();
export const dropsFreshUnhandled = () => calls().dropsFreshUnhandled();
export const callsBoxed = (what) => calls().callsBoxed(what);
export const dropsHandledInData = () => calls().dropsHandledInData();
export const dropsUnhandledInData = () => calls().dropsUnhandledInData();
