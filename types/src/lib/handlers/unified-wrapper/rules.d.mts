/**
 * A node's expression from the api root, as the engine names it in a TypeError for the node (#1303): `api.ns` for
 * the node at `ns`, `api.ns.deep` for a member below it, `api[Symbol(…)]` for a symbol-keyed segment.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {Array<PropertyKey>} propChain - The member chain below the node (a waiting proxy's), or none.
 * @returns {string} The expression.
 * @internal
 */
export function nodeExpression(wrapper: any, propChain: Array<PropertyKey>): string;
/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RulesLayer(Base: Function): Function;
/**
 * One unread getter of a module (#1606): the node it belongs to, its key, the getter itself, and the api path its
 * answer is recorded at.
 */
export type UnreadGetter = {
    wrapper: object;
    key: string;
    getter: Function;
    path: string;
};
//# sourceMappingURL=rules.d.mts.map