/**
 * The path pattern of a rule target: the target with its level suffix (`:call`, `:read`, `:access`, `:write`,
 * `:full`) or hook-type suffix left off, as the access checks match it (see PermissionManager#parseLevelTarget and
 * PermissionManager#parseHookTarget). A target with no such suffix is its own pattern.
 * @param {string} target - A rule target.
 * @returns {string} Its path pattern.
 * @example
 * rulePathPattern("vault.secret:call"); // "vault.secret"
 * rulePathPattern("db.*:error"); // "db.*"
 */
export function rulePathPattern(target: string): string;
export class PermissionManager extends ComponentBase {
    [x: number]: () => PermissionManager;
    /**
     * Property name for auto-discovery by _initializeComponents.
     * @type {string}
     * @static
     */
    static slothletProperty: string;
    /**
     * Creates a new PermissionManager instance.
     *
     * @param {object} slothlet - Parent slothlet instance.
     * @example
     * const pm = new PermissionManager(slothlet);
     */
    constructor(slothlet: object);
    /**
     * Add a permission rule.
     *
     * @param {object} rule - The rule definition.
     * @param {string} rule.caller - Glob pattern matching caller API paths.
     * @param {string} rule.target - Glob pattern matching target API paths.
     * @param {string} rule.effect - "allow" or "deny".
     * @param {string|null} [ownerModuleID=null] - Module ID that owns this rule.
     * @param {string|null} [ruleId=null] - Optional rule ID to reuse (for replay).
     * @param {string|null} [layer=null] - Explicit precedence layer; derived from `ownerModuleID` when null.
     * @returns {string} The rule ID (generated or reused).
     * @throws {SlothletError} PERMISSION_RULE_INVALID if rule is malformed.
     * @example
     * pm.addRule({ caller: "payments.**", target: "db.write", effect: "allow" }, "mod_abc123");
     */
    addRule(rule: {
        caller: string;
        target: string;
        effect: string;
    }, ownerModuleID?: string | null, ruleId?: string | null, layer?: string | null): string;
    /**
     * Remove a permission rule by ID.
     * A module cannot remove rules it owns (immutability).
     *
     * @param {string} ruleId - The rule ID to remove.
     * @param {string|string[]|null} [callerModuleID=null] - Module ID of the caller attempting removal; a list when
     *   the caller acts for several modules (#597), none of which may own the rule.
     * @returns {boolean} True if the rule was removed.
     * @throws {SlothletError} PERMISSION_SELF_MODIFY if caller owns the rule.
     * @example
     * pm.removeRule("perm-3", "mod_other");
     */
    removeRule(ruleId: string, callerModuleID?: string | string[] | null): boolean;
    /**
     * Add an event rule (#407). Separate three-level construct from {@link addRule}: `effect` is
     * "deny" | "notify" | "allow". Matched most-specific-wins with the same layered tiebreak; the
     * EventManager uses it to resolve each subscriber's delivery level.
     *
     * @param {object} rule - The event-rule definition.
     * @param {string} rule.caller - Glob matching the SUBSCRIBER's api path.
     * @param {string} rule.event - Glob matching the event name.
     * @param {"deny"|"notify"|"allow"} rule.effect - Delivery level.
     * @param {object|Function|Array<object|Function>} [rule.condition] - Optional condition(s).
     * @param {string|null} [ownerModuleID=null] - Owning module id ("__builtin__" for framework).
     * @param {string|null} [ruleId=null] - Optional rule id to reuse (for reload replay).
     * @param {string|null} [layer=null] - Explicit precedence layer; derived from ownerModuleID when null.
     * @returns {string} The rule id.
     * @throws {SlothletError} PERMISSION_RULE_INVALID if the rule is malformed.
     * @example
     * pm.addEventRule({ caller: "orders.**", event: "orders.*", effect: "allow" }, "mod_orders", null, "manifest");
     */
    addEventRule(rule: {
        caller: string;
        event: string;
        effect: "deny" | "notify" | "allow";
        condition?: object | Function | (object | Function)[] | undefined;
    }, ownerModuleID?: string | null, ruleId?: string | null, layer?: string | null): string;
    /**
     * Remove an event rule by id. A module cannot remove an event rule it owns (immutability),
     * mirroring {@link removeRule}.
     *
     * @param {string} ruleId - The event-rule id.
     * @param {string|string[]|null} [callerModuleID=null] - Module id attempting removal; a list when the caller
     *   acts for several modules (#597), none of which may own the rule.
     * @returns {boolean} True if a rule was removed.
     * @throws {SlothletError} PERMISSION_SELF_MODIFY if the caller owns the rule.
     */
    removeEventRule(ruleId: string, callerModuleID?: string | string[] | null): boolean;
    /**
     * Resolve the delivery level for a subscriber/event pair (#407): "deny" | "notify" | "allow".
     * Most-specific-wins with the layered tiebreak (see {@link RULE_LAYER_RANK}); falls back to the
     * base default (`permissions.events.policy`, built-in "notify") when no rule matches. A host
     * subscription (no module caller) is trusted like a host-initiated call and always resolves "allow".
     *
     * Event levels are part of the permission system, so the pool follows its mode: while it is not on (`"off"`,
     * which is also what no `permissions` config means, and `"disabled"`) no event rule is evaluated and every
     * subscription resolves "allow", as call and read rules are not evaluated there. An instance that has shut down
     * resolves "deny".
     *
     * @param {string|null} subscriberPath - The subscribing module's api path, or null for the host.
     * @param {string} eventName - The event name being subscribed to / emitted.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @returns {"deny"|"notify"|"allow"} The resolved delivery level.
     */
    resolveEventLevel(subscriberPath: string | null, eventName: string, runtimeContext?: object | null): "deny" | "notify" | "allow";
    /**
     * Monotonic epoch that changes on every event-rule mutation. The EventManager caches resolved
     * levels against it and re-resolves only when it changes.
     * @returns {number} The current event-rules epoch.
     */
    get eventRulesEpoch(): number;
    /**
     * Whether any event rule carries a condition. When false, a resolved subscriber level depends
     * only on the rule set and can be safely cached against {@link eventRulesEpoch}; when true, the
     * level can vary with the per-request context and must be re-resolved on each emit.
     * @returns {boolean} True if at least one event rule has a condition.
     */
    get hasConditionalEventRules(): boolean;
    /**
     * Register (or replace) a named principal — a resolver that turns a caller identity into
     * authorization facts for rules that declare `requires: [name]` (#459).
     *
     * The first registrant owns the name. Only that owner (same module) or the host may register it
     * again; a re-registration swaps the resolver and bumps the principal's epoch, so every cached
     * value is discarded and re-resolved on next use. Another module claiming an owned name throws.
     *
     * @param {string} name - Principal name, as rules list it in `requires`.
     * @param {object} definition - The resolver definition.
     * @param {function(object): *} definition.key - Maps the runtime context to this principal's identity
     *   key (e.g. `(ctx) => ctx.user?.id`). Synchronous. A `null`/`undefined` key means "no identity":
     *   rules requiring this principal do not match for that call.
     * @param {function(*): *} definition.resolve - Resolves the facts for an identity key. May be async.
     * @param {number} [definition.ttl] - Optional time-to-live in milliseconds for a resolved value.
     * @param {string|string[]|null} [ownerModuleID=null] - Registering module's id; `null` for the host. A list when the
     *   registrant acts for several modules (#597): each has to own an existing name, the first owns a new one.
     * @param {function(Function, Array<*>): *} [invoke=null] - Runs the resolver as its registering
     *   module, so anything the resolver calls is attributed to that module rather than to whichever
     *   caller's call triggered the resolve. `null` (host registrations) calls `resolve` directly.
     * @param {string|null} [file=null] - The file of the code that registered it, for a reload of a path that runs only some files (#1449).
     * @returns {void}
     * @throws {SlothletError} PERMISSION_SEALED when the control surface is sealed.
     * @throws {SlothletError} INVALID_ARGUMENT when the name or definition is malformed.
     * @throws {SlothletError} PERMISSION_PRINCIPAL_NAME_OWNED when another module owns the name.
     * @example
     * pm.registerPrincipal("roles", { key: (ctx) => ctx.user?.id, resolve: (id) => loadRoles(id), ttl: 30_000 }, "roles_mod");
     */
    registerPrincipal(name: string, definition: {
        key: (arg0: object) => any;
        resolve: (arg0: any) => any;
        ttl?: number | undefined;
    }, ownerModuleID?: string | string[] | null, invoke?: (arg0: Function, arg1: Array<any>) => any, file?: string | null): void;
    /**
     * Unregister a principal. Only its owner or the host may do so. Rules that require it stop
     * matching (their calls fall to `policy`).
     *
     * @param {string} name - Principal name.
     * @param {string|string[]|null} [callerModuleID=null] - Calling module's id, or a list of them (#597); `null` for the host.
     * @returns {boolean} True when a principal was removed.
     * @throws {SlothletError} PERMISSION_SEALED when the control surface is sealed.
     * @throws {SlothletError} PERMISSION_PRINCIPAL_NOT_OWNER when a module other than the owner calls it.
     * @example
     * pm.unregisterPrincipal("roles");
     */
    unregisterPrincipal(name: string, callerModuleID?: string | string[] | null): boolean;
    /**
     * Invalidate a principal's cached facts — for one identity, or for every identity when
     * `identityKey` is omitted. The next call needing it re-resolves. Only the owner or the host may
     * invalidate. Deliberately allowed after `seal()`: revoking access must keep working once the
     * policy surface is frozen.
     *
     * A resolve already in flight for an invalidated identity is discarded when it settles, so a
     * revocation that lands mid-resolve is never overwritten by the pre-revocation answer.
     *
     * @param {string} name - Principal name.
     * @param {*} [identityKey] - Identity to invalidate; omit (`undefined`) to invalidate all identities.
     * @param {string|string[]|null} [callerModuleID=null] - Calling module's id, or a list of them (#597); `null` for the host.
     * @returns {boolean} True when the principal exists.
     * @throws {SlothletError} PERMISSION_PRINCIPAL_NOT_OWNER when a module other than the owner calls it.
     * @example
     * pm.invalidatePrincipal("roles", "user-42");
     */
    invalidatePrincipal(name: string, identityKey?: any, callerModuleID?: string | string[] | null): boolean;
    /**
     * Whether a principal with this name is registered.
     *
     * @param {string} name - Principal name.
     * @returns {boolean} True when registered.
     * @example
     * pm.hasPrincipal("roles");
     */
    hasPrincipal(name: string): boolean;
    /**
     * Drop every principal (#459) and every rule (#625) owned by a removed module. Called when a whole module is
     * removed (`api.slothlet.api.remove(moduleID)`), so neither a resolver nor a grant outlives the module.
     *
     * @param {string} moduleID - The removed module's id.
     * @returns {void}
     * @example
     * pm.onModuleRemoved("roles_mod");
     */
    onModuleRemoved(moduleID: string): void;
    /**
     * Put every principal owned by a reloaded module to sleep (#459). The registered resolver is a
     * closure over the PRE-reload module — its state (a grants table, a connection) is not the state
     * the reloaded module now holds — so it must not keep answering. The principal goes dormant: the
     * module keeps the name, cached values are discarded, and rules requiring it do not match until
     * the module registers it again (typically from its `initialize` routine).
     *
     * @param {string} moduleID - The reloaded module's id.
     * @param {Set<string>|null} [files=null] - The files a reload of a path runs again (#1449): only principals registered by
     *   code of those files sleep. Null puts every one of the module's to sleep.
     * @returns {void}
     * @example
     * pm.onModuleReloaded("roles_mod");
     */
    onModuleReloaded(moduleID: string, files?: Set<string> | null): void;
    /**
     * Reserve a principal name for a module without a resolver (#459). Used when a full reload replays
     * a module's registration: the reloaded module's code replaced the resolver the history recorded,
     * so the name is held for its owner — nobody else can claim it — but stays dormant until the owner
     * registers again. An existing registration under the name is left untouched.
     *
     * @param {string} name - Principal name.
     * @param {string} ownerModuleID - Owning module's id.
     * @returns {void}
     * @example
     * pm.reservePrincipal("roles", "roles_mod");
     */
    reservePrincipal(name: string, ownerModuleID: string): void;
    /**
     * List the principals a caller→target call needs resolved before its rules can be evaluated —
     * every `(principal, identity)` pair required by a matching `requires` rule whose value is missing,
     * expired, or from an older epoch (#459). Empty on the fast path (nothing stale, no `requires`
     * rules, or enforcement would short-circuit before rules), so a call with an empty result is
     * enforced synchronously exactly as before.
     *
     * @param {string} callerPath - Caller API path.
     * @param {string} targetPath - Target API path.
     * @param {string|null} [callerFilePath=null] - Caller source file path.
     * @param {string|null} [targetFilePath=null] - Target source file path.
     * @param {object|null} [runtimeContext=null] - Per-request context the principals key from.
     * @returns {Array<{ name: string, identityKey: * }>} Stale pairs to resolve; empty when none.
     * @example
     * const stale = pm.stalePrincipals("callers.a", "project.files.list", "/a.mjs", "/files.mjs", ctx);
     */
    stalePrincipals(callerPath: string, targetPath: string, callerFilePath?: string | null, targetFilePath?: string | null, runtimeContext?: object | null): Array<{
        name: string;
        identityKey: any;
    }>;
    /**
     * Resolve the given `(principal, identity)` pairs and cache the results (#459). Concurrent requests
     * for one pair share a single resolve. Never rejects: a resolver that throws leaves its pair
     * unresolved, so the rules that need it fail closed, and the failure is reported as a diagnostic.
     *
     * @param {Array<{ name: string, identityKey: * }>} pairs - Pairs from {@link stalePrincipals}.
     * @returns {Promise<void>} Settles once every pair has resolved or failed.
     * @example
     * await pm.resolvePrincipals(pm.stalePrincipals(caller, target, cf, tf, ctx));
     */
    resolvePrincipals(pairs: Array<{
        name: string;
        identityKey: any;
    }>): Promise<void>;
    /**
     * Silent query: check whether a caller path is allowed to access a target path.
     * Never emits lifecycle or debug events — use {@link enforceAccess} at actual enforcement points.
     * May read/write the resolved-decision cache unless `options.useCache` is explicitly `false`.
     *
     * @param {string} callerPath - The calling module's API path.
     * @param {string} targetPath - The target API path being accessed.
     * @param {string|null} [callerFilePath=null] - Caller's source file path (for self-call bypass).
     * @param {string|null} [targetFilePath=null] - Target's source file path (for self-call bypass).
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @param {{ useCache?: boolean, operation?: "call"|"read"|"access" }|null} [options=null] - Query options.
     * @param {boolean} [options.useCache=true] - Read/write resolved decision cache.
     * @param {"call"|"read"|"access"} [options.operation="call"] - What is asked: a call, a read, or both (`"access"`,
     *   allowed only when the call and the read are). Each is decided by the rules whose level covers it.
     * @returns {boolean} True if access is allowed.
     * @example
     * const allowed = pm.checkAccess("payments.charge", "db.write", "/src/pay.mjs", "/src/db.mjs");
     * const readable = pm.checkAccess("payments.charge", "db.rows", null, null, null, { operation: "read" });
     */
    checkAccess(callerPath: string, targetPath: string, callerFilePath?: string | null, targetFilePath?: string | null, runtimeContext?: object | null, options?: {
        useCache?: boolean;
        operation?: "call" | "read" | "access";
    } | null): boolean;
    /**
     * Silent query: whether a rule — not the default policy alone — refuses a caller the read of a path. The self
     * form's listing holds a node member the bare default policy refuses (it is traversal, listed with nothing of it
     * readable) and drops one a rule names: the decision's own event tells the two apart ("permission:default" is the
     * policy's, any other refusal a rule's or module privacy's). Read with the same resolved-decision cache
     * enforcement uses, so the two answers agree.
     *
     * @param {string|null} callerPath - The reading module's API path.
     * @param {string} targetPath - The target API path the read is decided at.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @param {"read"|"call"} [operation="read"] - The operation asked about.
     * @returns {boolean} True when a rule, or module privacy, refuses it.
     * @example
     * pm.ruleRefusesRead("probe", "config"); // false under { policy: "deny" } with no rule
     * pm.ruleRefusesRead("probe", "slothlet"); // true under a deny rule on slothlet.**
     */
    ruleRefusesRead(callerPath: string | null, targetPath: string, runtimeContext?: object | null, operation?: "read" | "call"): boolean;
    /**
     * Check whether a condition payload matches the provided runtime context.
     * Mirrors permission rule condition semantics used during enforcement.
     *
     * @param {Record<string, unknown>|Function|Array<Record<string, unknown>|Function>|null|undefined} condition - Rule condition payload.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @returns {boolean} True when condition semantics match the runtime context.
     * @example
     * const ok = pm.matchesCondition({ role: "admin" }, { role: "admin" });
     */
    matchesCondition(condition: Record<string, unknown> | Function | Array<Record<string, unknown> | Function> | null | undefined, runtimeContext?: object | null): boolean;
    /**
     * Make a decision without announcing it: no audit event and no debug record for what it refuses or allows. For a
     * decision that only shapes what a description holds: nothing was asked to run, so the access it decides is
     * announced when it is made, by the call that makes it.
     *
     * @template T
     * @param {function(): T} decide - Makes the decision. It runs synchronously.
     * @returns {T} What it returned.
     *
     * @example
     * const decision = pm.silently(() => pm.decideWrite("reader", "acc"));
     */
    silently<T>(decide: () => T): T;
    /**
     * Enforce access: check whether a caller is allowed to access a target and emit audit events.
     * Called at actual module invocation points (applyTrap, enforceInternalPermission).
     * Use {@link checkAccess} for silent queries that should not generate audit events.
     *
     * @param {string} callerPath - The calling module's API path.
     * @param {string} targetPath - The target API path being accessed.
     * @param {string|null} [callerFilePath=null] - Caller's source file path (for self-call bypass).
     * @param {string|null} [targetFilePath=null] - Target's source file path (for self-call bypass).
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @param {PermissionCallMeta|null} [callMeta=null] - Call/construct metadata (#455): `{ args, target }`
     *   from the invocation, forwarded to function conditions as their second argument. Null for reads,
     *   hooks, the internal control surface, and silent queries.
     * @param {{ principalGrace?: boolean, moduleCaller?: boolean, newMember?: boolean, heldMember?: boolean, operation?: "call"|"read", via?: ReadonlyArray<string>, noSelfBypass?: boolean }|null} [options=null] - Enforcement options.
     * @param {boolean} [options.principalGrace=false] - Accept a principal whose epoch is current even if its
     *   `ttl` has elapsed (#459). Set only by a promoted call re-enforcing right after its resolve.
     * @param {boolean} [options.noSelfBypass=false] - The self-call bypass is not taken: the check asks the
     *   rules whatever the caller's file is. Set for the every-module hold's modules (#1726), whose co-sign is
     *   asked by their rules where the bypass answers for code of a file calling its own.
     * @param {boolean} [options.moduleCaller=false] - The caller is a module even though no source file is
     *   known for it (#508). A module-private target is then denied outright instead of being judged by
     *   the `permissions.private.host` policy, which is what a null `callerFilePath` otherwise means.
     * @param {ReadonlyArray<string>} [options.via] - Origin marker added to the audit payload: the method path as segments
     *   (`via: ["slothlet", "permissions", "global", "check", "call"]`), so an
     *   audit consumer can tell a query from the gate of a real call.
     * @param {boolean} [options.newMember=false] - The target is a member a module is about to create, which will be the
     *   caller's own once written: the default policy alone does not refuse it (a matching rule still decides). A
     *   private (underscore-prefixed) member belongs to the node that holds it, so module privacy refuses creating one on
     *   a node of another module's, as it refuses reading one there; `targetFilePath` is then the holding node's source
     *   file.
     * @param {boolean} [options.heldMember=false] - The target is a member a value beneath a node holds (a class's
     *   prototype, an instance's): a private one is the node's, so module privacy decides it by the module owning the
     *   nearest path above it that has an owner; `targetFilePath` is then that node's source file.
     * @param {"call"|"read"} [options.operation="call"] - The operation gated: a call (or construct), or a read. Each
     *   is decided by the rules whose level covers it; a write is held to the read.
     * @param {function(string): boolean} [options.dataMember] - Given for a read of data: whether a path above the
     *   target is an object member of a module's data. A deny rule naming such a member's path exactly then covers the
     *   target too, as a rule on `path.**` would, so what the member holds is denied with it unless a more specific rule
     *   allows it.
     * @returns {boolean} True if access is allowed.
     * @example
     * if (!pm.enforceAccess("payments.charge", "db.write", "/src/pay.mjs", "/src/db.mjs")) {
     *   throw new SlothletError("PERMISSION_DENIED", { caller, target });
     * }
     */
    enforceAccess(callerPath: string, targetPath: string, callerFilePath?: string | null, targetFilePath?: string | null, runtimeContext?: object | null, callMeta?: PermissionCallMeta | null, options?: {
        principalGrace?: boolean;
        moduleCaller?: boolean;
        newMember?: boolean;
        heldMember?: boolean;
        operation?: "call" | "read";
        via?: ReadonlyArray<string>;
        noSelfBypass?: boolean;
    } | null): boolean;
    /**
     * Refuse a rule module code writes — through `rules.add`, the `permissions` of an `api.add` it makes, or a module's
     * manifest — that names a host-only caller-identity utility (`slothlet.pin`, `slothlet.pin.caller`,
     * `slothlet.pin.as`, `slothlet.bind`) by its literal prefix: only the host grants or changes those. A broader
     * pattern (`slothlet.**`, `**`) is not refused; it never grants one either (see {@link #evaluate}).
     *
     * @param {object} rule - The rule (`{ target, … }`).
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_RULE_HOST_ONLY` when the rule names one.
     * @example
     * pm.assertNotHostOnlyRule({ caller: "mod.**", target: "slothlet.pin", effect: "allow" }); // throws
     */
    assertNotHostOnlyRule(rule: object): void;
    /**
     * Place a rule module code is registering — through `slothlet.permissions.rules.add` / `rules.remove`, or the
     * `permissions` option of an `api.add` it makes (#625) — and refuse it when the module may not.
     *
     * By default a module manages rules only for its own subtree: the rule's target pattern (a call, hook, or
     * write target alike) must have a non-empty literal prefix (the segments before the first glob segment)
     * inside the subtree the module owns, and must not name the framework's namespace, root functions, or
     * internal keys. Reaching any other target is the built-in default `{ caller: "**", target:
     * "slothlet.permissions.rules.add", effect: "deny" }`, which decides only that reach (calling `rules.add` for the
     * module's own subtree is not gated by it): an explicit allow on that target for the module — the host's, or
     * a manifest's — lifts it, and the module then manages rules for any target, as the host does.
     *
     * A rule module code adds is that module's rule, at the module layer (`module` for its own subtree, `manager`
     * for a rule beyond it), ranked with a manifest's: a host rule outranks it at equal specificity. A `module`
     * rule never lifts a built-in rule; a `manager` rule may, as a manifest's may. Host code is not placed: its
     * rules keep their usual owner and layer. Code the live runtime cannot attribute is refused.
     *
     * @param {object} rule - The rule (`{ target, … }`).
     * @param {object|null} [writer] - The module code registering it, when an entry point captured it before an await
     *   lost it; read now when omitted. Null is host code.
     * @returns {{ownerModuleID: string|null, layer: string|null, writer: object|null}} Owner and layer to register the
     *   rule with, and the module code registering it (see {@link pinConditions}); all null for host code.
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when module code may not manage a rule on that target.
     * @example
     * const { ownerModuleID, layer } = pm.placeModuleRule(rule);
     * pm.addRule(rule, ownerModuleID, null, layer);
     */
    placeModuleRule(rule: object, writer?: object | null): {
        ownerModuleID: string | null;
        layer: string | null;
        writer: object | null;
    };
    /**
     * A rule's condition as module code registers it: each function in it runs as that module (#625).
     *
     * A function condition is called while some other call is checked, so on its own it would run as that call's
     * caller, and whatever it did through `self` — a write, a call — would be judged as that caller's. Pinned to the
     * module that registered the rule, it has that module's standing and no other, as the module's own code does.
     * A plain-data condition, and any condition host code registers, is handed back as it is.
     *
     * @param {*} condition - The condition, as {@link snapshotRule} copied it.
     * @param {object|null} writer - The module code registering the rule, as {@link placeModuleRule} returned it;
     *   null for host code.
     * @returns {*} The condition, its functions pinned to `writer`.
     * @example
     * const { writer } = pm.placeModuleRule(rule);
     * pm.addRule({ ...rule, condition: pm.pinConditions(rule.condition, writer) });
     */
    pinConditions(condition: any, writer: object | null): any;
    /**
     * Refuse module code removing a rule it may not (#625). Host code removes any rule.
     *
     * A module removes the rules owned by its own module — those its code added; the ones registered on its behalf
     * (its manifest's, an `api.add`'s) then meet the self-modification guard of {@link removeRule}. A module allowed
     * to manage rules beyond its subtree (see {@link placeModuleRule}) also removes other modules' rules, never the
     * host's (instance or runtime layer) or the framework's: to override one, it adds a rule of its own, which
     * normal precedence then weighs.
     *
     * @param {string} ruleId - The rule about to be removed.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when module code may not remove the rule.
     * @example
     * pm.assertModuleRuleRemoval("perm-12");
     */
    assertModuleRuleRemoval(ruleId: string): void;
    /**
     * Refuse module code removing an event rule it may not (#625), as {@link assertModuleRuleRemoval} does for a call
     * or write rule. Host code removes any event rule.
     *
     * @param {string} ruleId - The event rule about to be removed.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when module code may not remove the event rule.
     * @example
     * pm.assertModuleEventRuleRemoval("evt-12");
     */
    assertModuleEventRuleRemoval(ruleId: string): void;
    /**
     * A rule as it is registered: its own data fields, read once into a frozen copy (#625).
     *
     * The copy, not the object handed in, is what is checked, registered, and replayed on a reload, so a field that
     * answers differently on a later read, or a change to the object afterwards, changes nothing. A field that is an
     * accessor is refused. Anything that is no object is handed back for the rule validation to refuse.
     *
     * @param {*} rule - The rule handed in.
     * @returns {*} The frozen copy, or `rule` when it is no object.
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when a field is an accessor.
     * @example
     * const rule = pm.snapshotRule(input);
     */
    snapshotRule(rule: any): any;
    /**
     * An event rule as it is registered (`{ caller, event, effect, condition }`), read once into a frozen copy, as
     * {@link snapshotRule} reads a call or write rule (#625).
     *
     * @param {*} rule - The event rule handed in.
     * @returns {*} The frozen copy, or `rule` when it is no object.
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when a field is an accessor.
     * @example
     * const rule = pm.snapshotEventRule(input);
     */
    snapshotEventRule(rule: any): any;
    /**
     * Check a call or write rule as {@link addRule} would, without registering it, so a caller that registers rules
     * after other work can refuse a bad one before doing that work (#872).
     *
     * @param {object} rule - The rule, as {@link snapshotRule} copied it.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` or `PERMISSION_RULE_UNKNOWN_TARGET` when the rule is refused.
     * @example
     * pm.assertRuleValid(pm.snapshotRule(input));
     */
    assertRuleValid(rule: object): void;
    /**
     * Check an event rule as {@link addEventRule} would, without registering it (#872).
     *
     * @param {object} rule - The event rule, as {@link snapshotEventRule} copied it.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_RULE_INVALID` when the rule is refused.
     * @example
     * pm.assertEventRuleValid(pm.snapshotEventRule(input));
     */
    assertEventRuleValid(rule: object): void;
    /**
     * Refuse module code changing global metadata (#625): `metadata.global` changes what every node reports, every
     * other module's included, so it is the host's by a built-in deny an allow for the module lifts. Like the other
     * built-in rules it applies only while the permission system is on. It is checked once the call's arguments are
     * valid, so a malformed call reports what is wrong with it first; the call gate leaves the built-in deny to this
     * check, and weighs every other rule on the target as usual. Host code is not checked.
     *
     * @param {object|null} module - The calling module's wrapper ({@link selfModuleReader}), or null.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_DENIED` when no allow lifts the built-in deny for the module.
     * @example
     * pm.assertGlobalMetadataWrite(selfModuleReader(slothlet));
     */
    assertGlobalMetadataWrite(module: object | null): void;
    /**
     * Refuse module code a built-in capability no rule opens for it (see {@link CAPABILITIES}). Only while the permission
     * system is on; host code is never checked. The rules whose target is exactly `capability:<name>` decide for the
     * caller's path, ranked as any rule is; a broader target (`**`) never names a capability.
     *
     * @param {object|null} caller - The module code's wrapper (the leaf running, or the file's own node for its top
     *   level), the reader standing for code no one accounts for, or null for the host.
     * @param {string} name - The capability.
     * @param {string} route - What the code used, for the error (`new Function`, `vm.runInThisContext`, …).
     * @param {"foreign-filename"|"binding"|null} [refusal=null] - Refuse whatever the rules say, for this reason: code
     *   compiled under the name of a real file outside the caller's own folder, or through Node's binding, whose names
     *   cannot be read.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_CAPABILITY_REFUSED` when no rule opens the capability for the caller, or for `refusal`.
     * @example
     * pm.assertCapability(leaf, "code", "new Function");
     */
    assertCapability(caller: object | null, name: string, route: string, refusal?: "foreign-filename" | "binding" | null): void;
    /**
     * Refuse a file's top-level code, as it first loads, a built-in capability (see {@link assertCapability}): decided
     * for each path the code can run as (its module path, as the loader reads it before the build), all of which have to
     * be opened.
     *
     * @param {ReadonlyArray<string>} paths - The paths.
     * @param {string} name - The capability.
     * @param {string} route - What the code used.
     * @param {"foreign-filename"|"binding"|null} [refusal=null] - Refuse whatever the rules say, for this reason.
     * @returns {void}
     * @throws {SlothletError} `PERMISSION_CAPABILITY_REFUSED`.
     * @example
     * pm.assertCapabilityForPaths(["ext.render"], "code", "new Function");
     */
    assertCapabilityForPaths(paths: ReadonlyArray<string>, name: string, route: string, refusal?: "foreign-filename" | "binding" | null): void;
    /**
     * The built-in capabilities and the callers the rules open each for: for each capability, in the order code,
     * imports, loader, the `caller` patterns of the allow rules whose target is exactly `capability:<name>`, most
     * specific first, then the higher layer, then the newest. The built-in denies are not listed; a rule with a
     * condition is listed as it is, its condition not evaluated.
     *
     * @returns {Array<{name: string, allowed: string[]}>} The report.
     * @example
     * pm.capabilityReport(); // [{ name: "code", allowed: ["ext.render"] }, { name: "imports", allowed: [] }, …]
     */
    capabilityReport(): Array<{
        name: string;
        allowed: string[];
    }>;
    /**
     * Decide a module's write to an api path by the write rules (`pattern:write`, #625): assigning, defining,
     * or deleting a member at `targetPath` (a symbol-keyed member: the path of the node it is on), or changing
     * the prototype or extensibility of the node there.
     *
     * Write rules are part of the permission system: with the system off (no `permissions` config, `enabled: false`,
     * or after {@link disable}) none is evaluated, the built-in ones — the framework's namespace and root functions,
     * and the framework's own keys on api nodes — included, and the ownership rule alone decides. An allow is a
     * grant, a lift of a built-in rule included: the write goes through whatever the module owns. With no matching
     * write rule the rules say nothing — `policy` grants nothing here — and the ownership rule alone decides.
     * A denial is audited like any other.
     *
     * @param {string} callerPath - Api path of the module writing.
     * @param {string} targetPath - Api path written.
     * @param {object|null} [runtimeContext=null] - Per-request context for condition evaluation.
     * @returns {"deny"|"grant"|null} The decision; null when no write rule matches or the system is off.
     * @example
     * pm.decideWrite("payments.charge", "slothlet.pin"); // "deny" — the built-in rule denies it
     */
    decideWrite(callerPath: string, targetPath: string, runtimeContext?: object | null): "deny" | "grant" | null;
    /**
     * The write rules whose caller pattern matches `callerPath`, as one string of their ids: two callers given the same
     * string are answered alike by the write rules for every write either could make. Kept until the rules change.
     *
     * @param {string} callerPath - Api path of a module's function.
     * @returns {string} The ids, in the order the rules were added; empty while the system is off or no rule names it.
     * @example
     * pm.writeRulesFor("reader.x") === pm.writeRulesFor("reader.y"); // true when no write rule tells the two apart
     */
    writeRulesFor(callerPath: string): string;
    /**
     * What the write rules say about every write `callerPath` could make at `targetPath` or anywhere beneath it (#667),
     * read from the rule set alone and kept until the rules change: `"deny"` when a rule could refuse one of them (a
     * deny whose pattern can reach the subtree, or one with a condition), `"grant"` when allows cover the whole subtree
     * and nothing could refuse, and null when the rules leave it to ownership. A value held as itself takes no check of
     * its own, so a reader is handed one only when nothing beneath its path would be refused for it. The built-in rules
     * on the framework's own keys of api nodes are left out: a value beneath a node is no node.
     *
     * @param {string} callerPath - Api path of the module writing.
     * @param {string} targetPath - Api path of the subtree's root.
     * @returns {"deny"|"grant"|null} The verdict; null while the system is off.
     * @example
     * pm.writeSubtree("reader.x", "owner.Foo.prototype"); // "grant" under { caller: "reader.**", target: "owner.**:write", effect: "allow" }
     */
    writeSubtree(callerPath: string, targetPath: string): "deny" | "grant" | null;
    /**
     * Whether the call and read rules could refuse `callerPath` a call or read at `targetPath`, on any ancestor of
     * it, or anywhere beneath it, read from the rule set alone: a deny `policy`, or a deny or conditional rule for
     * the caller whose target pattern can reach the subtree or one of its ancestors (a deny on the subtree's parent
     * refuses every read beneath it). A value held as itself takes no check of its own, so a reader is handed one
     * that reaches a node's own members only when no read of them could be refused. Hook-target rules decide no read.
     *
     * @param {string} callerPath - Api path of the module reading.
     * @param {string} targetPath - Api path of the subtree's root (`""` for the api root).
     * @param {Set<string>|null} [names=null] - The names of every key beneath the path, when they are known: a rule ending in
     *   another plain name can't match there.
     * @returns {boolean} True when some read could be refused; false while the system is off.
     * @example
     * pm.readMayRefuseBeneath("reader.at", "zz"); // true under { caller: "reader.**", target: "zz.tag", effect: "deny" }
     * pm.readMayRefuseBeneath("reader.at", "zz.deep"); // also true under { target: "zz", effect: "deny" }
     */
    readMayRefuseBeneath(callerPath: string, targetPath: string, names?: Set<string> | null): boolean;
    /**
     * Whether a write taking over the node at `targetPath` before it has loaded has to wait for the load (#2379), and
     * which refusal answers it: the write is held to the reads it takes over, and what the node will hold is unknown
     * until its module loads, so the question is decided from the rule set with the scan the api manager passes (the
     * folder entries the start-up scan listed for the node, `null` when even those are unknown — a file's exports are
     * its module's, a file whose exports join a folder makes the folder's own members unknown, and the members code
     * wrote onto the node while it waited are known — the waiting changes' own record answers for them). A deny that
     * covers reads, whose condition holds now and whose pattern reaches beneath the target through that scan, refuses
     * — an allow that holds now and outranks it answers for it instead, the order the read gate decides one path with.
     * A deny whose reach the scan cannot settle (a file's exports, a folder a file's exports join) is in doubt, and so
     * is the policy: under a `deny` policy what no allow covers is refused, and whether the file holds a member no
     * allow covers is the file's to answer. Both refuse only until the node has loaded, then eager's answer stands —
     * the load answers them as `"await"`, and a refusal that is certain now (`"rules"`, the target's own read under a
     * deny policy among them) is one eager refuses at the write as well. What no rule refuses and the policy leaves
     * open, a takeover of ANOTHER module's node still waits for: whether a private member of that module sits beneath
     * depends on the file (`mayReachPrivate` answers whether privacy would refuse one), and that is asked for a delete
     * or replace, not for the stand-in freeze's own ask — a freeze through a stand-in lands on the view (#625, #672),
     * and the node's own traps hold the takeover when the freeze reaches them. So a write answers as eager does
     * whenever nothing of that can refuse — the owner's own folder, allows that cover the whole folder, no rule that
     * could apply beneath, the permission system off — and is refused where eager refuses it. The answer is `null`
     * when nothing refuses, `"rules"` when a rule refuses it now (its answer does not depend on the file, and the
     * caller reports its normal denial), and `"await"` when the answer depends on the node's content — the caller
     * names the paths to await ({@link unloadedWriteAwaitPaths} collects them from the same scan), and after those
     * have loaded the same write answers as eager does. Silent: a query, not an enforcement, so no audit event is
     * emitted for one.
     *
     * @param {string} callerPath - Api path of the module writing.
     * @param {string} targetPath - Api path of the node the write takes over.
     * @param {string|null} [callerFilePath=null] - The caller's source file.
     * @param {object|null} [runtimeContext=null] - Per-request context for condition evaluation.
     * @param {object|null} [options=null] - The write's own shape: `scan`, the target's scan level (see
     *   {@link ApiManager#unloadedScanLevel}); `takesOverNode`, whether the write takes the node itself over (a delete
     *   or a replace — false for the stand-in freeze's own ask, which takes no node over); `holderFilePath`, the
     *   node's own source file, for the privacy question; and `holderFolder`, what the node's own scan says about the
     *   files of a folder the write takes over (whether the folder's tree lists any file, and whether every file it
     *   lists sits in the caller's own folder), for the folder privacy scope.
     * @returns {string|null} `"rules"` or `"await"`, or null when nothing refuses; null while the system is off.
     * @example
     * pm.unloadedWriteRefuses("mod.mod", "ns.deep"); // "await" under a deny on ns.deep.inner.label, nothing loaded yet
     */
    unloadedWriteRefuses(callerPath: string, targetPath: string, callerFilePath?: string | null, runtimeContext?: object | null, options?: object | null): string | null;
    /**
     * The unloaded paths a refused write names, the ones its answer waits for ({@link unloadedWriteRefuses}): read
     * off the same scan the refusal was decided from, so the message lists what to await in one go and following it
     * literally is enough. A level whose members are unknown names the node it belongs to; a known folder's file
     * entries are named, and its subfolders are walked into — a deep path loads the folders above it on the way, so
     * only the leaves are listed, and a folder whose tree lists no file anywhere is named by none (nothing beneath it
     * is unknown). A loaded path is never listed.
     *
     * @param {string} targetPath - Api path of the node the write takes over.
     * @param {object|null} scan - The target's scan level, as {@link unloadedWriteRefuses} was handed it.
     * @returns {string[]} The dotted paths to await, empty when the answer waits for none.
     * @example
     * pm.unloadedWriteAwaitPaths("ext.nest", scan); // ["ext.nest.s1.t", "ext.nest.s2"]
     */
    unloadedWriteAwaitPaths(targetPath: string, scan: object | null): string[];
    /**
     * Whether any rule, for any caller, could refuse an unread getter's answer (#1606), read from the rule set alone:
     * a deny `policy`, or a deny or conditional rule whose target pattern reaches some path. The cheap first question
     * of a resolution: no rule of the kind means no getter of any module is ever run for one, and the caller is never
     * resolved. Hook-target rules decide no read.
     *
     * @returns {boolean} True when some rule could refuse some answer.
     */
    unreadGettersPossible(): boolean;
    /**
     * Whether any rule, for any caller, could refuse the answer of the unread getter at `path` (#1606), read from the
     * rule set alone: a deny `policy`, or a deny or conditional rule whose target pattern reaches the path. The
     * per-getter question of a derivation: no rule of the kind means the getter is not listed as one that matters.
     * Hook-target rules decide no read.
     *
     * @param {string} path - Api path of the getter (`"ns.go"`).
     * @returns {boolean} True when some rule could refuse the answer.
     */
    unreadGetterMayRefuse(path: string): boolean;
    /**
     * Whether `callerPath` may be refused the answer of the unread getter at `path` (#1606): a rule refuses the
     * caller the getter's own path, or — under an allow policy — some rule beneath it could refuse a read of what it
     * answers. Under a deny policy the getter counts unless the caller is allowed the whole subtree.
     *
     * @param {string} callerPath - Api path of the module using the function.
     * @param {string} path - Api path of the getter.
     * @returns {boolean} True when the caller may be refused the answer.
     */
    unreadGetterRefuses(callerPath: string, path: string): boolean;
    /**
     * What a resolution has done to the unread getter at `node`'s `key` (#1606): `"ran"` once it has run, `"threw"`
     * once it has run and thrown. A getter runs once; what it answers decides from then on — until the module's code
     * is another's: a reload keeps the node and replaces its code, and the getter the node holds now has not run, so
     * the state holds only for the module's ownership generation it ran in.
     *
     * @param {object} node - The node the getter belongs to.
     * @param {string} key - The getter's key.
     * @returns {string|undefined} The state, or undefined when it has not run, or its module's generation moved on.
     */
    unreadGetterState(node: object, key: string): string | undefined;
    /**
     * Record that the unread getter at `node`'s `key` ran (#1606), and whether it threw, for the module's ownership
     * generation it ran in.
     *
     * @param {object} node - The node the getter belongs to.
     * @param {string} key - The getter's key.
     * @param {boolean} threw - Whether the getter threw.
     * @returns {void}
     */
    unreadGetterMarkRun(node: object, key: string, threw: boolean): void;
    /**
     * The generation of a module's unread-getter record (#1606): the count of the loads of the module's own
     * registrations, kept in the ownership stack and moved when the module's own registration is replaced — a
     * reload, a cross-module `replace` taking its entries off the api, or a removal (see
     * `moduleLoadCount` in `handlers/ownership`). Another module merging onto one of the module's paths moves no
     * generation, and a host `clock` option freezes no count. A reload keeps a module's nodes and replaces their
     * code, so what a getter ran, or what a caller was told, holds only for the generation its module's records
     * were touched in — the getter the node holds now has not run, whatever its predecessor did.
     *
     * @param {string} moduleID - The module's id.
     * @returns {number} The generation.
     */
    unreadModuleGeneration(moduleID: string): number;
    /**
     * The version of a module's unread-getter record (#1606): the module's ownership generation, added to the
     * version a recorded getter answer bumped. A decision about the module's unread getters holds for the version
     * it was made in: a reload moves the generation, a recorded answer moves the count.
     *
     * @param {string} moduleID - The module's id.
     * @returns {number} The version.
     */
    unreadModuleVersion(moduleID: string): number;
    /**
     * What a caller was last told about a module's unread getters (#1606), good for the epoch and module version
     * given: whether its unidentified functions are refused to the caller, and the getter whose throw said so. The
     * caller is named by its module: every leaf of the module is told the same.
     *
     * @param {string} callerID - The caller module's id.
     * @param {string} moduleID - The module's id.
     * @param {number} epoch - The rule epoch the decision would hold for.
     * @param {number} version - The module version the decision would hold for.
     * @returns {{refuse: string|null}|undefined} The decision, or undefined when none holds.
     */
    unreadMemoGet(callerID: string, moduleID: string, epoch: number, version: number): {
        refuse: string | null;
    } | undefined;
    /**
     * Keep what a resolution told a caller about a module's unread getters (#1606), for the epoch and module version
     * it was decided in.
     *
     * @param {string} callerID - The caller module's id.
     * @param {string} moduleID - The module's id.
     * @param {number} epoch - The rule epoch it was decided in.
     * @param {number} version - The module version it was decided in.
     * @param {string|null} refuse - The path of the getter whose throw refuses the caller's unidentified functions,
     *   or null when nothing refuses them.
     * @returns {void}
     */
    unreadMemoSet(callerID: string, moduleID: string, epoch: number, version: number, refuse: string | null): void;
    /**
     * A read of a module recorded what one of its getters answered (#1606): decisions made about the module's unread
     * getters hold no more, and the next one is made again from the getters as they now stand.
     *
     * @param {string} moduleID - The module's id.
     * @returns {void}
     */
    unreadGettersAnswered(moduleID: string): void;
    /**
     * Whether a write rule grants `callerPath` the write to `targetPath` ({@link decideWrite} answering
     * `"grant"`), with no audit.
     *
     * @param {string} callerPath - Api path of the module writing.
     * @param {string} targetPath - Api path written.
     * @param {object|null} [runtimeContext=null] - Per-request context for condition evaluation.
     * @returns {boolean} Whether the write is granted.
     * @example
     * pm.isWriteGranted("guest.x", "victim.v.note"); // true under { caller: "guest.**", target: "victim.**:write", effect: "allow" }
     */
    isWriteGranted(callerPath: string, targetPath: string, runtimeContext?: object | null): boolean;
    /**
     * Call-gate query (#508): would `callerPath` be allowed to CALL `targetPath` with `args`? The
     * audited, argument-aware twin of {@link checkAccess} — it evaluates exactly what the real call gate
     * evaluates, for a supplied caller identity, without invoking anything.
     *
     * - Function conditions receive `callMeta = { args, target: targetPath }`, the shape the call gate
     *   builds, so a rule that authorizes on the resource named in the call answers correctly.
     * - The caller is a MODULE with no source file: the self-call bypass never applies, and a
     *   module-private (`_`-prefixed) target is denied outright rather than judged by the
     *   `permissions.private.host` policy.
     * - A `requires` rule whose principal is stale is resolved first and the decision re-evaluated
     *   with principal grace, mirroring a promoted call (#459). Only then is the result a Promise; the
     *   fast path (nothing stale) answers synchronously.
     * - Audit events emit as for a real call (`permission:denied` always, `allowed`/`default` under
     *   `audit: "verbose"`), with `via: ["slothlet", "permissions", "global", "check", "call"]` in the payload so a probing peer is visible.
     * - Disabled enforcement answers `true`, like {@link checkAccess}.
     *
     * @param {string} callerPath - The supplied caller's api path (non-empty).
     * @param {string} targetPath - The target api path being called (non-empty).
     * @param {Array<*>} [args=[]] - The arguments of the call being asked about; omit for an argument-less call.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @returns {boolean|Promise<boolean>} The gate's decision; a Promise only when a stale principal had to be resolved.
     * @throws {SlothletError} INVALID_ARGUMENT when `callerPath` / `targetPath` is not a non-empty string
     *   or `args` is neither an array nor null/undefined.
     * @example
     * const ok = pm.checkCall("client.app", "project.files.list", ["p1"], { user: "u1" });
     * if (ok instanceof Promise) await ok;
     */
    checkCall(callerPath: string, targetPath: string, args?: Array<any>, runtimeContext?: object | null): boolean | Promise<boolean>;
    /**
     * Enforce whether a caller may register or fire a hook of `hookType` on `hookPath`.
     *
     * Layered resolution: module privacy first, so another module's private member is never hooked whatever a rule
     * allows; then hook-target rules (`pattern:type`) decide when any match; otherwise the
     * decision falls back to the CALL decision for `hookPath` — a path the caller may not call may
     * not be hooked either. A specific-type rule (`:before`) outranks an any-type rule (`:hook`).
     * Host-registered hooks (no owner identity) are always allowed (the trusted host). A hook on a leaf in
     * the owner's own source file (`callerFilePath === targetFilePath`) is allowed ahead of every rule, as a
     * call to that leaf is, and emits `permission:self-bypass` (#995); the framework surface (`slothlet.*`)
     * and module privacy are decided before that bypass. Emits audit events; use {@link checkHookAccess}
     * for a silent query (fire-time filtering).
     *
     * @param {string|null} callerPath - Hook owner's API path (the registering module); null for a
     *   host-registered hook (no owner identity), which is always allowed.
     * @param {string} hookPath - Concrete API path (fire-time) or registration pattern (registration).
     * @param {string} hookType - Hook type: "before", "after", "always", "error", or "around".
     * @param {string|null} [callerFilePath=null] - Owner's source file path (for the self-hook bypass).
     * @param {string|null} [targetFilePath=null] - Source file slothlet recorded for the leaf at `hookPath`
     *   (for the self-hook bypass). Pass it only for a hook on an exact path, never for a pattern; null when
     *   there is no record, which means no bypass.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @returns {boolean} True if hooking is allowed.
     * @example
     * if (!pm.enforceHookAccess("audit.log", "db.write", "error", "/src/audit.mjs", "/src/db.mjs")) {
     *   throw new SlothletError("PERMISSION_DENIED", { caller, target });
     * }
     */
    enforceHookAccess(callerPath: string | null, hookPath: string, hookType: string, callerFilePath?: string | null, targetFilePath?: string | null, runtimeContext?: object | null): boolean;
    /**
     * Silent variant of {@link enforceHookAccess} — never emits audit/lifecycle events. Used for
     * fire-time hook filtering, where emitting on every intercepted call would flood the audit stream.
     *
     * @param {string|null} callerPath - Hook owner's API path; null for a host-registered hook (always allowed).
     * @param {string} hookPath - Concrete API path being hooked.
     * @param {string} hookType - Hook type: "before", "after", "always", "error", or "around".
     * @param {string|null} [callerFilePath=null] - Owner's source file path (for the self-hook bypass).
     * @param {string|null} [targetFilePath=null] - Source file slothlet recorded for the leaf at `hookPath`
     *   (for the self-hook bypass, #995). The hook manager passes it for a hook registered on exactly
     *   `hookPath`, so a self-hook admitted at on()-time keeps firing; a pattern hook passes null and goes
     *   through the rules for every concrete path.
     * @param {object|null} [runtimeContext=null] - Per-request ALS context for condition evaluation.
     * @returns {boolean} True if hooking is allowed.
     * @example
     * const visible = pm.checkHookAccess(hook.ownerPath, "db.write", "after");
     */
    checkHookAccess(callerPath: string | null, hookPath: string, hookType: string, callerFilePath?: string | null, targetFilePath?: string | null, runtimeContext?: object | null): boolean;
    /**
     * Get all rules that match a given target path: a rule's target is matched by its path pattern, its level suffix
     * (`:call`, `:read`, `:access`, `:write`, `:full`) or hook-type suffix left off, so every rule deciding an access at
     * the path is listed.
     *
     * @param {string} targetPath - Target API path to check.
     * @returns {Array<object>} Array of matching rule objects (serialized).
     * @example
     * const rules = pm.getRulesForPath("db.write");
     */
    getRulesForPath(targetPath: string): Array<object>;
    /**
     * Get all rules owned by a given module.
     *
     * @param {string} moduleID - Module ID to look up.
     * @returns {Array<object>} Array of rule objects (serialized).
     * @example
     * const rules = pm.getRulesByModule("mod_abc123");
     */
    getRulesByModule(moduleID: string): Array<object>;
    /**
     * Get all rules where the caller pattern matches a given caller path.
     * Used by `self.rules()` to show what rules affect the calling module.
     *
     * @param {string} callerPath - Caller API path.
     * @returns {Array<object>} Array of matching rule objects (serialized).
     * @example
     * const rules = pm.getRulesForCaller("payments.charge");
     */
    getRulesForCaller(callerPath: string): Array<object>;
    /**
     * Whether a rule deciding calls for `callerPath` names `targetPath` apart from `broaderPath`: its path pattern (the
     * target without its level suffix) matches `targetPath` and not `broaderPath`. A rule that decides no call (a
     * `:read` or `:write` level, a hook target) plays no part.
     *
     * @param {string} callerPath - The caller's api path.
     * @param {string} targetPath - The path asked about.
     * @param {string} broaderPath - The path it would otherwise be decided under.
     * @returns {boolean} True when such a rule exists.
     * @example
     * pm.callRuleNamesBeyond("mod.fn", "slothlet.context.run.self", "slothlet.context.run");
     */
    callRuleNamesBeyond(callerPath: string, targetPath: string, broaderPath: string): boolean;
    /**
     * Enable the permission system globally.
     *
     * @returns {void}
     * @example
     * pm.enable();
     */
    enable(): void;
    /**
     * Seal the control surface (one-way, no unseal). After sealing, `enable`, `disable`, `addRule`,
     * `removeRule`, `setReadGating`, `registerPrincipal`, and `unregisterPrincipal` throw
     * `PERMISSION_SEALED`. Enforcement continues to evaluate normally, and `shutdown()` and
     * `invalidatePrincipal()` still work. Idempotent — calling twice is a no-op.
     * @returns {void}
     * @example
     * pm.seal();
     */
    seal(): void;
    /**
     * Built-in deny rules for the default routines' root paths (#529), applied once the instance's
     * `routines` config has been normalized.
     *
     * @description
     * A default routine (`slothlet.defaults.routines` — `initialize` → `startup`, `shutdown` →
     * `shutdown`) is the framework's own lifecycle entry point while it is configured, so its root path
     * (`api.initialize()`, `api.shutdown()`) is host-only, like `slothlet.shutdown`. The rule is added
     * only for a default that is present in the effective `routines` list, matched on name AND mode: a
     * renamed routine, the same name with a different mode, a replaced list or `routines: []` leaves
     * those paths as ordinary routines with no built-in rule. Decided per instance at load time — a
     * reload re-runs it against the same config, a restart against the original one. The root entry
     * points (`api.shutdown()`, a routine's root cascade) check their path at entry only;
     * framework-internal runs of the same routines are never gated.
     *
     * @param {Array<{name: string, mode: string}>|null|undefined} routines - Normalized routines config.
     * @returns {void}
     * @example
     * pm.applyDefaultRoutineRules(config.routines);
     */
    applyDefaultRoutineRules(routines: Array<{
        name: string;
        mode: string;
    }> | null | undefined): void;
    /**
     * Whether the control surface has been sealed.
     * @returns {boolean} True if sealed.
     * @example
     * if (pm.isSealed()) { ... }
     */
    isSealed(): boolean;
    /**
     * Disable the permission system globally (all calls allowed).
     *
     * @returns {void}
     * @example
     * pm.disable();
     */
    disable(): void;
    /**
     * Switch the permission system's mode at runtime: `"on"` (or `true`) turns it on, `"off"` (or `false`) off.
     * `"strict"` is chosen in the config only, so it can be neither entered nor left here. `"disabled"` is also chosen
     * in the config only: an instance started disabled can be switched on or off, but none can be switched to it (asking
     * for it while already disabled changes nothing). Refused once the control surface is sealed.
     *
     * @param {"on"|"off"|"strict"|"disabled"|boolean} value - The mode to switch to.
     * @returns {void}
     * @throws {SlothletError} PERMISSION_STRICT_FIXED under strict, or when `value` is `"strict"`; PERMISSION_SEALED
     *   once sealed; INVALID_ARGUMENT for `"disabled"` (unless already disabled) or any other value.
     * @example
     * pm.setMode("on");
     * pm.setMode(false);
     */
    setMode(value: "on" | "off" | "strict" | "disabled" | boolean): void;
    /**
     * Whether the permission system is currently enabled.
     *
     * @returns {boolean} True if enabled.
     * @example
     * if (pm.isEnabled()) { ... }
     */
    isEnabled(): boolean;
    /**
     * Whether the permission system was on when the instance shut down. Values handed to modules as views while it
     * was on are still held to what their holders could write then.
     *
     * @returns {boolean} True when it was.
     * @example
     * if (pm.isEnabled() || pm.wasOnAtShutdown()) { ... }
     */
    wasOnAtShutdown(): boolean;
    /**
     * Run the permission baseline as the instance starts (see `helpers/permission-baseline`), when the mode is on or
     * strict. Under on, each check not met is one warning; under strict, any check not met refuses the start.
     * @param {"node"|"browser"} envTarget - Where the instance runs.
     * @param {"async"|"live"} [runtime="async"] - The instance's runtime (see {@link runBaseline}).
     * @returns {Promise<void>}
     * @throws {SlothletError} PERMISSION_BASELINE_UNMET under strict, naming the checks not met.
     * @example
     * await pm.checkBaseline("node", "async");
     */
    checkBaseline(envTarget: "node" | "browser", runtime?: "async" | "live"): Promise<void>;
    /**
     * The mode, what the permission baseline found when the instance started, and the capabilities rules open.
     * @returns {{mode: string, baseline: {met: boolean|null, checks: Array<{id: string, met: boolean, reason: string|null}>}, capabilities: Array<{name: string, allowed: string[]}>}}
     *   The report; `baseline.met` is null when no check ran (the mode was off or disabled at start).
     * @example
     * pm.report(); // { mode: "on", baseline: { met: true, checks: [...] }, capabilities: [...] }
     */
    report(): {
        mode: string;
        baseline: {
            met: boolean | null;
            checks: Array<{
                id: string;
                met: boolean;
                reason: string | null;
            }>;
        };
        capabilities: Array<{
            name: string;
            allowed: string[];
        }>;
    };
    /**
     * The permission system's mode: `"on"` (every rule applies), `"strict"` (as on, chosen in the config only, with the
     * permission baseline met), `"off"` (only the built-in rules that keep module code off the framework's own namespace,
     * root functions, and keys on api nodes, and the host rules on what they cover), or `"disabled"` (nothing applies).
     *
     * @returns {"on"|"strict"|"off"|"disabled"} The mode.
     * @example
     * pm.mode(); // "off" with no permissions config
     */
    mode(): "on" | "strict" | "off" | "disabled";
    /**
     * Whether a built-in write rule covers a write to `targetPath`: the framework's own namespace, root functions, and
     * keys on api nodes. Such a write is checked unless the permission system is disabled.
     *
     * @param {string} targetPath - Api path written.
     * @returns {boolean} Whether a built-in write rule covers it.
     * @example
     * pm.coversWrite("slothlet.metadata"); // true
     */
    coversWrite(targetPath: string): boolean;
    /**
     * Whether terminal data-value property reads are permission-gated.
     * Separate from {@link isEnabled} so call enforcement is unaffected by this default-on
     * flag (opt out via `permissions.gating.read: false`).
     *
     * @returns {boolean} True if read gating is enabled.
     * @example
     * if (pm.isReadGatingEnabled()) { ... }
     */
    isReadGatingEnabled(): boolean;
    /**
     * Whether a function read out of the api keeps the identity of the module that read it.
     *
     * Consulted on the read path, so it is a method rather than a config lookup: reading it off the
     * manager is one call instead of walking the instance's config object on every property read.
     *
     * @returns {boolean} True when captured references stay attributed to their capturer.
     * @example
     * if (pm.isCaptureEnabled()) { ... }
     */
    isCaptureEnabled(): boolean;
    /**
     * Whether `permissions.owner` is on (#509): a module may reach every leaf it currently owns.
     *
     * @returns {boolean} True when the owner grant applies.
     * @example
     * if (pm.isOwnerGrantEnabled()) { ... }
     */
    isOwnerGrantEnabled(): boolean;
    /**
     * Whether an api path targets a module-private (`_`/`__`-prefixed) member (#260).
     *
     * @param {string|null|undefined} targetPath - Dotted api path of the read/call target.
     * @returns {boolean} True when the terminal segment is underscore-prefixed.
     * @public
     *
     * @description
     * The wrapper layer consults this at its trusted-root short-circuits: a host-initiated
     * read/call normally bypasses enforcement entirely, but a private-named target must still
     * route through {@link enforceAccess} so the configured `permissions.private.host` policy
     * applies and the denial is audited like any other.
     */
    public isPrivateTarget(targetPath: string | null | undefined): boolean;
    /**
     * Whether module privacy lets a module reach the private members a value beneath a node holds (a class's prototype),
     * as reading or creating one there would be decided: always while the permission system is off, and otherwise only
     * for the module the members are private to. Silent: nothing is audited.
     *
     * @param {string|null} callerPath - The module's api path; null for the host, which this never refuses.
     * @param {string} holderPath - The api path of the value holding the members.
     * @param {string|null} callerFilePath - The module's source file.
     * @param {string|null} holderFilePath - The source file of the node the value is beneath.
     * @param {object|null} [holderFolder=null] - What the node's own scan says about the files a FOLDER node holds:
     *   whether its tree lists any file, and whether every file it lists sits in the caller's own folder. Under the
     *   folder scope a folder node is judged by the folder itself, not its parent, so a takeover of it waits for the
     *   load when a file of another folder sits beneath.
     * @param {string|null} [callerOwner] - The caller's module, for a question asked before the caller's own leaf is
     *   recorded; the leaf's recorded owner when left out.
     * @returns {boolean} True when privacy would refuse none of them.
     * @public
     * @example
     * pm.mayReachPrivate("creator.read", "owned.Box.prototype", "/m/creator.mjs", "/m/owned.mjs"); // false
     */
    public mayReachPrivate(callerPath: string | null, holderPath: string, callerFilePath: string | null, holderFilePath: string | null, holderFolder?: object | null, callerOwner?: string | null): boolean;
    /**
     * Enable or disable read-level permission gating at runtime.
     * Unlike {@link enable}/{@link disable}, this does not clear the resolved cache —
     * the flag only controls whether property reads consult the rule set; it never
     * changes the allow/deny outcome of an evaluated caller→target pair.
     *
     * @param {boolean} value - True to gate terminal data-value reads, false to stop.
     * @returns {void}
     * @throws {SlothletError} INVALID_ARGUMENT if `value` is not a boolean.
     * @example
     * pm.setReadGating(true);
     */
    setReadGating(value: boolean): void;
    /**
     * Export all registered rules for replay during full reload.
     *
     * @returns {Array<object>} Snapshot of all current rules.
     * @example
     * const snapshot = pm.exportRules();
     */
    exportRules(): Array<object>;
    /**
     * Re-register rules exported by {@link exportRules}.
     * Called after a full reload to restore programmatic rules.
     *
     * @param {Array<object>} registrations - Snapshot returned by exportRules().
     * @returns {void}
     * @example
     * pm.importRules(snapshot);
     */
    importRules(registrations: Array<object>): void;
    /**
     * Cleanup permission manager on shutdown.
     * Clears all internal state.
     *
     * @returns {Promise<void>}
     * @example
     * await pm.shutdown();
     */
    shutdown(): Promise<void>;
    /**
     * Whether an allow rule for `callerPath` names something beneath `path` that a rule on `probePath`, a member of
     * `path` no rule names, does not stand for: a more specific allow, which lets what it names through though the rules
     * deny the caller the member's path and what it holds otherwise. It answers for what the rules could allow, so it
     * errs toward yes: a condition is taken to match. Kept for the rule epoch.
     * @param {string|null} callerPath - The caller's api path; null for a caller with none, which nothing allows.
     * @param {string} path - The member's api path.
     * @param {string} probePath - The path of a member of it no rule names.
     * @returns {boolean} Whether such a rule exists.
     * @internal
     *
     * @example
     * // rules: deny reader.** → owner.config.nested, allow reader.** → owner.config.nested.public
     * pm.allowsBeneath("reader", "owner.config.nested", probe); // true
     */
    allowsBeneath(callerPath: string | null, path: string, probePath: string, operation?: null): boolean;
    /**
     * Whether who calls `targetPath` can matter to the rules: false when no module could be refused the call, so nothing is
     * lost by not asking who is calling. A call is open to every module when no deny rule, no conditional rule and no
     * `requires` rule can match the target, whatever caller it names, and the default policy allows it (or an unconditional
     * allow for every module opens it under a deny policy). Not for a private or framework target, nor while the audit is
     * verbose (every decision is reported). Kept per path until the rules or the mode change.
     *
     * Asked of a read (`read` given), the question covers the path, its ancestors and everything beneath it: whether a
     * deny `policy`, or a deny or conditional rule, could refuse a read there to `read.caller` (any caller when none
     * is named). A decision that is reported must be made even where nothing refuses: every read under a verbose audit,
     * and a module's read of its own file (`read.ownFile`), which is always reported. Module-private paths are always
     * decided. While the system is off nothing is.
     *
     * @param {string} targetPath - The called path, or the path read (`""` for the api root).
     * @param {{caller?: string|null, ownFile?: boolean}|null} [read=null] - Ask about a read rather than a call.
     * @returns {boolean} True when a caller could be refused or the decision is reported, or the answer is not known
     *   to be no.
     * @internal
     *
     * @example
     * // policy "allow", a deny for `guest.**` on `probe.vault`
     * pm.callerMatters("probe.vault"); // true
     * pm.callerMatters("probe.open"); // false
     * // { caller: "other.**", target: "zz.tag", effect: "deny" }
     * pm.callerMatters("zz", {}); // true
     * pm.callerMatters("zz", { caller: "reader" }); // false
     */
    callerMatters(targetPath: string, read?: {
        caller?: string | null;
        ownFile?: boolean;
    } | null): boolean;
    /**
     * A number that changes whenever the outcome of a rule may have changed: a rule added or removed, the system
     * switched on or off, a module's rules dropped. What was decided from the rules and kept beside a value (whether
     * a function is handed another module's value itself or a view) is good for the epoch it was decided in.
     * @returns {number} The current rule epoch.
     * @example
     * const before = pm.ruleEpoch;
     * pm.addRule(rule);
     * pm.ruleEpoch !== before; // true
     */
    get ruleEpoch(): number;
    /**
     * Whether an allowed read verdict this manager makes may be kept beside the place it was made for and reused for
     * the same caller, until a rule changes: false while the audit is verbose (every allowed read is reported), and
     * while any call or read rule carries a condition or requires a principal, whose verdicts depend on the call's
     * context. Computed once per rule change.
     * @returns {boolean} True when verdicts may be kept.
     * @internal
     * @example
     * if (!pm.isVerdictMemoizable()) decideEveryAccess();
     */
    isVerdictMemoizable(): boolean;
    /**
     * Emit a debug message. Delegates to slothlet.debug().
     *
     * @param {string} category - Debug category.
     * @param {object} data - Debug data.
     * @returns {void}
     * @private
     */
    private debug;
    #private;
}
/**
 * Call/construct metadata threaded into a function condition's second argument so a rule can
 * authorize on the resource named in the call itself, not just ambient context (#455).
 *
 * Provided only at the call and construct enforcement gates — where the invocation's arguments
 * exist — and by the call-gate query {@link PermissionManager#checkCall} (#508), which is handed the
 * arguments it should evaluate against. Read gating, hook gating, event delivery, the internal
 * `slothlet.*` control surface, and silent queries evaluate conditions with `callMeta === null`, so a
 * function condition that reads `callMeta.args` must guard for its absence (or the rule must only
 * match targets that always gate at a call/construct site).
 */
export type PermissionCallMeta = {
    /**
     * - Arguments the target leaf was called/constructed with, or null.
     */
    args: Array<any> | null;
    /**
     * - Concrete (post-glob) target api path of the gated call.
     */
    target: string | null;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=permission-manager.d.mts.map