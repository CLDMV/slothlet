/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/main/ns/one.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:59:07-08:00 (1797580747)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file with no default whose named exports are lifted onto the folder: one of each shape.
 * @module api_test_lifted_objects/main/ns/one
 */

import { SHAPES, DATA } from "../../lib/shapes.mjs";

export const plain = SHAPES.plain();
export const nested = SHAPES.nested();
export const arr = SHAPES.arr();
export const inst = SHAPES.inst();
export const instPrivate = SHAPES.instPrivate();
export const getterObj = SHAPES.getterObj();
export const frozen = SHAPES.frozen();
export const nullProto = SHAPES.nullProto();
export const ownProxy = SHAPES.ownProxy();
export const map = DATA.map();
export const set = DATA.set();
export const date = DATA.date();
export const str = DATA.str();
export const num = DATA.num();
export const nul = DATA.nul();
export const undef = DATA.undef();
export const fn = DATA.fn();
export const secret = SHAPES.plain();

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {}).main_plain = plain;
