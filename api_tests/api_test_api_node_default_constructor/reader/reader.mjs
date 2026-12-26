/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_node_default_constructor/reader/reader.mjs
 *	@Date: 2026-12-01T03:51:20-08:00 (1796125880)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:58:24-08:00 (1796126304)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Asks another module's default data about its constructor and prototype through `self`.
 * @module api_test_api_node_default_constructor/reader
 */

import { self } from "@cldmv/slothlet/runtime";
import { ask, askProto } from "../lib/ask.mjs";

/**
 * What another module's node answers about its constructor and prototype through `self`.
 * @param {string} module - The module's api name.
 * @param {string} key - The node's key.
 * @returns {object} The answers.
 */
export const constructorOf = (module, key) => ask(self[module][key]);

/**
 * What another module's node answers through `__proto__`, read through `self`.
 * @param {string} module - The module's api name.
 * @param {string} key - The node's key.
 * @returns {object} The answers.
 */
export const protoOf = (module, key) => askProto(self[module][key]);
