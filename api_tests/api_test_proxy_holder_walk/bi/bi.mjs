/**
 * @fileoverview A built-in as the default export, with a string and an object exported beside it.
 * @module api_tests/api_test_proxy_holder_walk/bi/bi
 */

export default new Map([["s", "value"]]);

/** An object beside the map. */
export const extra = { v: "beside" };

/** A string beside the map. */
export const word = "w";
