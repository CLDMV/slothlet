/**
 * Whether a child of a subtree walk is the subtree's own: its own api path is under the root's. The test both subtree
 * walks make (#625): a node stored under the path from elsewhere — an alias, another path's live node — is not the
 * subtree's, so the walks stop at it (see {@link releaseReplacedSubtree}); the alias stays whole, and the live node
 * keeps its records.
 * @param {object|null} child - The child wrapper, resolved.
 * @param {string} root - The subtree root's api path.
 * @returns {boolean} Whether the child's own api path is under the root's.
 * @internal
 *
 * @example
 * if (subtreeChildUnder(childWrapper, rootPath)) walkInto(childWrapper);
 */
export function subtreeChildUnder(child: object | null, root: string): boolean;
/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function NodesLayer(Base: Function): Function;
//# sourceMappingURL=nodes.d.mts.map