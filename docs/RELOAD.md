# Runtime API Mutations & Reload

Slothlet supports three runtime mutation operations - `add`, `remove`, and `reload` - that let you evolve the API surface after initialization without destroying existing references. All three share a common proxy-based reference preservation system so callers never need to re-acquire the API object. For the opposite of a reload — throwing away everything that happened at runtime — see [`api.slothlet.restart()`](#apislothletrestart).

---

## Table of Contents

- [Enabling Mutations](#enabling-mutations)
- [api.slothlet.api.add()](#apislothletapiadd)
- [api.slothlet.api.leaves()](#apislothletapileaves)
- [api.slothlet.api.remove()](#apislothletapiremove)
- [api.slothlet.api.reload()](#apislothletapireload)
- [Eager vs Lazy Reload Behavior](#eager-vs-lazy-reload-behavior)
- [Reference Preservation](#reference-preservation)
- [ESM / CJS Cache Busting](#esm--cjs-cache-busting)
- [Operation History and Replay](#operation-history-and-replay)
- [Module Ownership (moduleID)](#module-ownership-moduleid)
- [Calls During a Full Reload, and After One Fails](#calls-during-a-full-reload-and-after-one-fails)
- [api.slothlet.restart()](#apislothletrestart)
- [Lifecycle Events](#lifecycle-events)

---

## Enabling Mutations

All three operations are enabled by default and individually gated by the `api.mutations` config:

```javascript
const api = await slothlet({
	base: "./api",
	api: {
		mutations: {
			add: true, // default
			remove: true, // default
			reload: true // default
		}
	}
});
```

Disabling a mutation throws `API_MUTATION_DISABLED` when that method is called. Set all three to `false` to create a locked, immutable API after build.

---

## `api.slothlet.api.add()`

Mounts API modules into the live API at runtime — from a directory, a single file, an array of paths, or **in-memory exports** (no filesystem).

```javascript
await api.slothlet.api.add(apiPath, folderPath, options);
```

| Parameter             | Type                                                        | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiPath`             | `string`                                                    | Dot-separated path where modules are mounted (e.g. `"plugins"`, `"plugins.tools"`). Pass `""` or `null` to add directly to root.                                                                                                                                                                                                                                                                                                                                                          |
| `folderPath`          | `string \| string[] \| Function \| Record<string, unknown>` | What to mount: a **directory** to scan, a **single file** (`.mjs`/`.cjs`/`.js`), an **array** of file/folder paths, a bare **function** (mounts as one callable leaf), a **plain object** used directly as the export map (its keys mount as leaves), or the **`{ exports, ...options }`** shorthand (the `exports` value is the export map; sibling keys apply as options). The last two are synthetic / in-memory leaves — no filesystem. Relative paths resolve from the calling file. |
| `options.id`          | `string?`                                                   | Stable module id. Used for targeted `reload()` and `remove()`. Generated if omitted (including for synthetic leaves).                                                                                                                                                                                                                                                                                                                                                                     |
| `options.collision`   | `string \| { mode?, force?, mutate? }?`                     | What happens when the mount meets an existing path. `force: true` replaces whatever is there regardless of the collision mode. `mode` and `mutate` (and a bare mode string) are locked unless config `api.collision.override` is true. `mode` takes the same modes as the config, in any case; an unknown mode is refused with `INVALID_ARGUMENT`.                                                                                                                                        |
| `options.metadata`    | `object?`                                                   | Metadata to apply to loaded API paths after mount.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `options.replay`      | `boolean?`                                                  | Whether `api.slothlet.reload()` replays this add (default `true`). Locked like `collision.mode`.                                                                                                                                                                                                                                                                                                                                                                                          |
| `options.permissions` | `{ allow?, deny? }?`                                        | Rules the module mounts with.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `options.version`     | `{ tag, default?, metadata? }?`                             | Mount as one version of the path; see [VERSIONING.md](VERSIONING.md).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `options.hidden`      | `string \| string[]?`                                       | Glob(s) hiding files/folders from this mount, matched against each entry's path relative to the **added** folder (files match extension-stripped). Same syntax and semantics as the init-time [`hidden`](./CONFIGURATION.md#hidden) option, `!` globs over the built-in `.`/`__` rule included. Persisted, so `reload()` re-applies it.                                                                                                                                                   |

**Validation.** A mount `apiPath` may not contain a `__proto__` / `constructor` / `prototype` segment (a prototype-pollution guard) or the reserved internal separator `__slothlet_sep__`; a supplied `moduleID` may not contain the reserved separator either (see [Module Ownership](#module-ownership-moduleid)). Any of these is refused up front with a validation error (`API_PATH_INVALID` / `MODULE_ID_RESERVED_SEPARATOR`) rather than mounted.

**Examples:**

```javascript
// Mount a plugins folder at api.plugins
await api.slothlet.api.add("plugins", "./plugins");

// Mount a single file — its exports mount AT the apiPath
await api.slothlet.api.add("plugins.tools", "./tools/string-utils.mjs");

// Mount several paths at once (files and/or folders)
await api.slothlet.api.add("plugins", ["./a.mjs", "./b.mjs", "./extras"]);

// Mount with stable ID for later reload/remove
await api.slothlet.api.add("plugins", "./plugins", { id: "core-plugins" });
await api.slothlet.api.remove("core-plugins"); // remove by ID
await api.slothlet.api.reload("core-plugins"); // reload by ID

// Root-level mount - exports appear directly on api.*
await api.slothlet.api.add("", "./extra-root");
await api.slothlet.api.add(null, "./extra-root");
```

An `add()` of a module that was removed before loads its files from disk again, so edits made in between are picked up (see [ESM / CJS Cache Busting](#esm--cjs-cache-busting)).

### Synthetic / in-memory leaves (no filesystem)

`add()` also accepts inline content in place of a path — useful in browser mode, tests, or when composing behavior programmatically. The value flows through the same flatten + wrap pipeline a file would, so `self` / `context` / hooks / permissions apply identically, in both eager and lazy mode.

```javascript
// A bare function → one callable leaf at the apiPath
await api.slothlet.api.add("synth.greet", (name) => `Hello, ${name}`);
await api.synth.greet("Nate"); // "Hello, Nate"

// An { exports } object → multiple named leaves under the apiPath
await api.slothlet.api.add("tools", {
	exports: { ping: () => "pong", pong: () => "ping" }
});
await api.tools.ping(); // "pong"

// A plain object (no `exports` key) IS the exports map — its keys mount as leaves, even keys
// that happen to share an option name. The 2nd arg is never scanned for options.
await api.slothlet.api.add("util", { upper: (s) => s.toUpperCase() });
await api.slothlet.api.add("cfg", { id: "x" }); // mounts api.cfg.id = "x" (content, not an option)

// A default function with named exports → the function at the apiPath, the named exports as its members
await api.slothlet.api.add("calc", {
	exports: { default: (n) => n * 2, half: (n) => n / 2 }
});
await api.calc(4); // 8
await api.calc.half(4); // 2

// Shorthand: when the inline object carries an `exports` key, its sibling keys ARE options
// (here a custom module `id`), exactly as if passed third. `exports` must be present.
await api.slothlet.api.add("svc", { exports: { ping: () => "pong" }, id: "svc-id" });

// Mount at root ("" or null) — exports land directly on api.*
await api.slothlet.api.add("", { exports: { ping: () => "pong" } }); // api.ping
```

An object's exports flatten exactly as a file's exports would — a lone `default` becomes the leaf, named exports become child leaves, and a `default` plus named exports follows the same flatten rules a file with those exports does. **A plain object is always content:** its own keys mount as leaves (a function value as a callable leaf, a non-function value as a data leaf), so options are never auto-extracted from the 2nd argument — pass them third. As a shorthand, an inline object that includes an **`exports`** key is split: `exports` is the content, and the remaining sibling keys are applied as options (an explicit 3rd-argument option wins on conflict). The original value is stored, so `reload(moduleID)` re-applies it (there is no file to re-read) while preserving the wrapper reference, and `remove(moduleID)` unmounts it. The moduleID is auto-generated just like a file-path add (unless supplied via options or the `{ exports, ... }` shorthand).

**Path deduplication (Rule 13 / F08):** When the scanned directory itself produces a top-level key matching the last segment of `apiPath`, slothlet deduplicates the namespace. For example, `api.add("math", dir_containing_math.mjs)` results in `api.math.*` - not `api.math.math.*`. See [API-RULES/API-FLATTENING.md](API-RULES/API-FLATTENING.md#f08-addapi-path-deduplication-flattening) for details.

**AddApi special file (Rule 11 / F06):** A file named `addapi.mjs` inside the scanned directory always merges its exports directly into the mount namespace, never creating an intermediate `.addapi.` level. See [API-RULES/API-FLATTENING.md](API-RULES/API-FLATTENING.md#f06-addapi-special-file-pattern).

---

## `api.slothlet.api.leaves()`

Enumerates the api paths a module owns — the inverse of the ownership tracking every mount already records. The answer is read from the loader's own records, never by walking the live api object, so it is complete under `mode: "lazy"` (the owned subtree is settled first).

```javascript
const moduleID = await api.slothlet.api.add("modules.acme.shop", "/path/to/extension/api");

await api.slothlet.api.leaves(moduleID);
// [["modules", "acme", "shop", "connect"], ["modules", "acme", "shop", "search"], …]  — callable paths, each as its segments

await api.slothlet.api.leaves("modules.acme.shop"); // same, keyed by mount endpoint
await api.slothlet.api.leaves("."); // the base load's own leaves
```

| Form           | Example               | Behavior                                                                |
| -------------- | --------------------- | ----------------------------------------------------------------------- |
| moduleID       | `"core-plugins"`      | The paths that mount contributed                                        |
| mount endpoint | `"modules.acme.shop"` | Resolved to the module mounted there                                    |
| any owned path | `"shop.ns"`           | Resolved to the owning module — the enumeration is always module-scoped |
| `"."` / `""`   | `"."`                 | The base load (the injected `slothlet.*` control tree is excluded)      |

The default return is the **callable** leaf paths — one entry per function a caller can invoke, the one-stub-per-callable contract. Each path is reported as its segments; join it (`path.join(".")`) for the dotted form. Pass `{ details: true }` for every owned path tagged with its kind:

```javascript
await api.slothlet.api.leaves("modules.acme.shop", { details: true });
// [
//   { path: ["modules", "acme", "shop"],            kind: "namespace" },
//   { path: ["modules", "acme", "shop", "connect"], kind: "function" },
//   { path: ["modules", "acme", "shop", "limit"],   kind: "data" }
// ]
```

An unknown key throws `MODULE_UNKNOWN`. Module callers pass through the same internal-permission gate as the rest of `slothlet.*` (`slothlet.api.leaves`); the host's bound handle is exempt from that gate, matching the carve-out documented in [PERMISSIONS.md](PERMISSIONS.md).

Enumeration is a disclosure surface, so the answer is scoped to the caller: [module-private members](PERMISSIONS.md#module-private-exports) the caller could not read are omitted, matching the redaction `Object.keys` already performs on the composed surface. A module sees its own module's privates and no other module's, and the host's bound handle is redacted too by default (`permissions.private.host: "deny"`). Pass `{ private: true }` — host only — for the unredacted list; a module asking for it is refused with `PERMISSION_DENIED` rather than quietly downgraded to the redacted answer. With permissions disabled nothing is private and nothing is filtered.

---

## `api.slothlet.api.remove()`

Removes API modules from the live API by API path, by moduleID, or — with the optional second argument, a module id — by **one module scoped to a path**.

```javascript
await api.slothlet.api.remove(target); // an api path or a module id
await api.slothlet.api.remove(apiPath, id); // scoped: only module id's nodes under apiPath
```

| Form               | Example                     | Behavior                                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API path           | `"plugins.tools"`           | Deletes the value at that dot-path from the API — the **whole subtree**, regardless of which module owns each node. When another module also holds the path itself (a later add replaced it), only the path's current owner comes off, as with `remove(apiPath, id)`, and the path reverts to the earlier owner |
| moduleID           | `"core-plugins"`            | Removes **all** paths owned by that moduleID (anywhere) and rolls ownership back to the previous owner                                                                                                                                                                                                          |
| apiPath + moduleID | `"plugins", "core-plugins"` | **Scoped:** removes only the nodes the module owns **at or under** `apiPath`, leaving other modules and that module's other mounts untouched                                                                                                                                                                    |

```javascript
// Remove a namespace by path (whole subtree)
await api.slothlet.api.remove("plugins.tools");

// Remove a module by ID (rolls back ownership for all its registered paths)
await api.slothlet.api.remove("core-plugins");

// Scoped: remove only modA's nodes under "shop" — modB's shop.b and the container survive
await api.slothlet.api.add("shop.a", "./a", { id: "modA" });
await api.slothlet.api.add("shop.b", "./b", { id: "modB" });
await api.slothlet.api.remove("shop", "modA"); // → true; api.shop.a gone, api.shop.b intact
```

A path removed whole is gone for every module that held something under it: a later `add()` at that path is then its only owner, so removing that add removes the path again rather than bringing back what the first removal took.

In v3 the scoped form took its arguments the other way round (`remove(moduleID, apiPath)`); v4 puts the path first, as every other form does. A v3 call such as `remove("modA", "shop")` is now read as path `"modA"` scoped to module `"shop"`, and returns `false` when nothing matches; `npx @cldmv/slothlet-migrate audit` flags these calls.

The scoped `remove(apiPath, id)` form is a **recursive per-node detach pinned to one module**: it walks every path that module owns at or under `apiPath` and, per node, removes it when the module was the sole owner or reverts it to the previous owner when the node is shared. A node still owned by another module is left in place, and a container is deleted only once nothing remains under it — so it survives while it still holds another module's descendants. It never blanket-deletes the subtree; that is what `remove(apiPath)` (the path as the first argument) is for. It returns `true` when it removed something, `false` when the module doesn't own the requested path (or the moduleID is unknown), and rejects a non-string `id` with `INVALID_ARGUMENT`.

Removing a module emits `impl:removed` lifecycle events for each affected path, triggers metadata cleanup for those paths, and cleans up the wrapper state.

Adding the module again after a removal loads its files from disk afresh, edits included, and their top level runs again (see [ESM / CJS Cache Busting](#esm--cjs-cache-busting)).

---

## `api.slothlet.api.reload()`

Reloads API modules from disk, busting ESM/CJS caches so updated source files are picked up. Existing wrapper proxy references are preserved - callers holding `api.math.add` continue to work after reload.

```javascript
await api.slothlet.api.reload(pathOrModuleID, options);
```

| Form        | Example                             | Behavior                                                   |
| ----------- | ----------------------------------- | ---------------------------------------------------------- |
| Base module | `null` / `undefined` / `""` / `"."` | Reloads all initially-loaded `base` modules                |
| API path    | `"plugins"`                         | Reloads all caches that contribute to or include that path |
| moduleID    | `"core-plugins"`                    | Reloads that single cache entry                            |

An add of a single file reloads by its moduleID or its path like any other: the file is read again and its exports stay where the add mounted them.

**Resolution order for path-based reload:**

1. Exact cache endpoint match
2. Child caches (endpoints under the path)
3. Ownership history (modules that registered the exact path)
4. Parent cache (most specific cache whose scope covers the path)

A reload by path rebuilds what loading that path builds: the folder at the path, or for a file, the files of its folder, plus any file that shares the path's name. When those files change what the load makes of a parent (a default export makes a folder callable, a flatten rule turns on or off), the parent changes the same way. Nothing else is read again. `reload(".")`, a mount's path and a module ID rebuild the whole module.

A path that no file or folder holds reloads the nearest level that exists. Listeners and principals that code of the files read again registered are dropped (that code runs again to register them); the ones registered by the module's other files stay.

**Options:**

| Option             | Default     | Description                                                   |
| ------------------ | ----------- | ------------------------------------------------------------- |
| `options.metadata` | `undefined` | Metadata to merge/update for the reloaded paths after rebuild |

**Examples:**

```javascript
// Reload base module (all initially-loaded dir modules)
await api.slothlet.api.reload();
await api.slothlet.api.reload(".");

// Reload a specific API path (finds contributing caches automatically)
await api.slothlet.api.reload("plugins");

// Reload by module ID (precise, single-cache rebuild)
await api.slothlet.api.reload("core-plugins");

// Reload and update metadata at the same time
await api.slothlet.api.reload("plugins", {
	metadata: { version: "2.0.0", reloadedAt: Date.now() }
});
```

---

## Eager vs Lazy Reload Behavior

This is the primary point where slothlet's behavior diverges between `mode: "eager"` and `mode: "lazy"`. The external API for reload is identical in both modes - the divergence is entirely internal, in how fresh module content is applied to existing wrapper proxies.

### Eager Mode - Direct Impl Replacement

In eager mode, every API namespace is a fully-materialized `UnifiedWrapper` whose implementation is already in memory. When reload runs:

1. The cache is rebuilt from disk (fresh import of all files)
2. `___setImpl(newImpl, moduleID)` is called on each existing wrapper
3. The new implementation object **replaces** the old one inside the wrapper
4. The wrapper proxy reference is unchanged - existing code keeps working

```text
Before reload:      api.math        ← wrapper proxy (unchanged ref)
                        └── ____impl = { add: fn_v1, subtract: fn_v1 }

After reload:       api.math        ← same proxy ref
                        └── ____impl = { add: fn_v2, subtract: fn_v2 }
```

The transition is synchronous and immediate. Any call to `api.math.add` after `await reload()` returns will invoke the new implementation.

### Lazy Mode - Wrapper Reset to Un-Materialized State

In lazy mode, API namespaces are proxy shells backed by a `materializeFunc` that loads modules on first access. When reload runs on a lazy wrapper that has **not yet been accessed** (or has been accessed and needs to be reset):

1. The cache is rebuilt from disk to obtain a fresh lazy wrapper shell
2. `___resetLazy(freshMaterializeFunc)` is called on the existing wrapper
3. The wrapper is returned to an **un-materialized state** with the new `materializeFunc`
4. All previously-materialized children are released from memory
5. The next access triggers fresh materialization from the updated source

```text
Before reload:      api.math        ← lazy proxy (unchanged ref)
                        materializeFunc → loads math_v1.mjs

After reload:       api.math        ← same proxy ref
                        materializeFunc → loads math_v2.mjs (fresh)
                        state: not materialized

On next access:     api.math.add    ← materializes fresh, returns fn_v2
```

**Key implication for lazy mode:** In eager mode, the reload result is immediately visible to all code paths. In lazy mode, the update is visible only **after the next access** to that namespace. Code that has already read `api.math.add` into a local variable holds the old function until the wrapper re-materializes.

If a lazy namespace **has already been materialized** when reload runs, the `___resetLazy` path still applies - the wrapper is reset, children are cleared, and the next access loads fresh content. The folder holds the children it had only weakly while it is reset. A child something outside the tree holds (`const leaf = api.d1.d2.leaf`) stays the node: when its folder loads again, the folder takes the same node back and fills it with the fresh code, so the reference is still `===` to `api.d1.d2.leaf`, as in eager mode. A child whose reference was dropped and collected before the folder loads again is built fresh, and the old one is released; one dropped but not yet collected may still be taken back, which nobody can tell apart. A reference taken before its node loaded is the lazy stand-in, not the loaded node: it keeps working and follows the fresh code, but it is not `===` to the loaded node, before or after a reload.

**Runtime writes are kept in both modes.** What code wrote onto a module's nodes at runtime (`api.math.extra = 1`, `self.math.cache = {}`, a value written over one of the module's own members) is there after the reload in eager and lazy mode alike. Eager mode keeps it on the nodes it reuses. Lazy mode records it on the node it resets and writes it back when that node loads again, so it is there from the first access on, next to the freshly loaded members. A write made through a lazy node that had not loaded yet is made before the reload, as eager mode would have made it: a reload that rebuilds a node still loading with a change queued on it waits for that load first. A node whose kind changes with the reload (a folder that becomes callable, or stops being) gets a new reference, as described below.

A value written below the reloaded folder — one written before the reload or after it, and a reference held to it from before the reload — reads correctly only once the folder is awaited (`await api.d1.d2; await api.d1.d2.d3;`). Awaiting a call under the folder, or `await api.slothlet.api.leaves("d1.d2")`, does the same. Before that the folder is un-materialized, and a read of the written value answers a function instead of the value the write kept (`inner[0]` is a function, `inner.length` is 0):

```javascript
await api.d1.d2.leaf.f();
await api.d1.d2.d3.deep.f();
api.d1.d2.d3.w3 = { q: () => "q", inner: ["a"] };
const inner = api.d1.d2.d3.w3.inner;
await api.slothlet.api.reload("d1.d2");
inner[0]; // a function, not "a" — the folder has not been awaited yet
await api.d1.d2;
await api.d1.d2.d3;
inner[0]; // "a"
```

**Root-level files are always eager even in lazy mode.** A `math.mjs` in the root `base` (not inside a subdirectory) is loaded eagerly and follows the eager reload path (`___setImpl`) even when `mode: "lazy"` is configured. Only subdirectory wrappers use the lazy reset path.

### Summary Table

|                           | Eager Mode                                 | Lazy Mode                                           |
| ------------------------- | ------------------------------------------ | --------------------------------------------------- |
| **Before first access**   | Impl already loaded                        | Proxy shell only (no impl)                          |
| **Reload mechanism**      | `___setImpl(newImpl)` - direct replacement | `___resetLazy(newMaterializeFunc)` - reset to shell |
| **Update visible**        | Immediately after `await reload()`         | On next access to that namespace                    |
| **Memory freed**          | Old impl replaced immediately              | Children nobody holds freed on reset                |
| **Root-level files**      | Eager path                                 | Eager path (root files always eager)                |
| **Subdirectory wrappers** | Eager path                                 | Lazy reset path                                     |
| **Proxy reference**       | Preserved                                  | Preserved                                           |
| **Runtime writes**        | Kept                                       | Kept (written back when the node loads again)       |

---

## Reference Preservation

The API object returned by `slothlet()` is a **stable proxy** that forwards property access to an internal `_currentApi` object. This means the same variable remains valid across reloads, `add()` calls, and `remove()` operations:

```javascript
const api = await slothlet({ base: "./api" });

// Add something at runtime
api.myProp = "custom";

// Reload from disk
await api.slothlet.api.reload();

// api is still valid - the same reference
console.log(typeof api.math.add); // "function" (fresh from disk)
console.log(api.myProp); // "custom" - a reload keeps runtime writes
```

A reload keeps what was written at runtime: a member set on the api root (`api.myProp = ...`), members written onto a module's nodes, and a value written over one of a module's own members (`api.math.add = customFn` stays `customFn`). This holds for a full reload (`api.slothlet.reload()`) and a reload by path or module ID (`api.slothlet.api.reload(...)`), in eager and lazy mode. A deletion is a write too: a member deleted at runtime (`delete api.math.add`, `delete api.config.nested.key`, `delete api.tool`) stays deleted, and a change to an exported array (`push`, an index set or delete, a `length` set) is kept, so the api reads after the reload as it read before it. A write or a delete made before a full reload is dropped where an `add()` or `remove()` made while the reload ran put another module in its place, and kept everywhere else, so the api reads as the same steps leave it with no reload. A replacing `add()` (`collision: { force: true }`, or the `replace` mode) drops what was changed in the member it lands on and below it from what stands there: the changes stay with the node the add put its own in place of, so removing the add gives that node back as it was written. Any other `add()` at a member of a node drops only a delete made at exactly that member, where the module now stands; a value written there that the add merged into keeps its changes. A `merge-replace` add settles the changes at each member its module brings by what the add did there when it ran, not by what the tree holds once the reload is done. Where it brought a leaf onto a node with a function, or onto a value written there that is not an object, it replaced what stood there, so the write or delete made at the member and the changes made below it go; when what it replaced was a node an earlier `add()` made while the reload ran had put there, the changes below the member stay with that earlier add, which settles them the same way. Where it brought a namespace, or a leaf onto a node with no function (a namespace one a module built, an object written there, or a lazy node not loaded yet when the add met it), it merged into the node there: an object written there stands as written, with what the add merged into it, and in a module's namespace the write or delete made at the member goes while the members the add does not bring keep their changes. The reload builds the add again the same way: a lazy node is loaded before the add's member lands on it only where the add met that node loaded. A member a later `remove()` took off the add's module keeps its changes. A folder whose only file flattens onto the node the add lands on (the file's default becomes the node's function) brings that function and the file's other exports, not a member named after the file, so a member of that name keeps its changes. The node's other members keep their changes. A merging `add()` keeps the node and its changes, and so does a `remove()` that takes off only the share of a module merged into a node another module also holds. A `remove()` that took a node off drops its changes. A function's own `name` and `length` follow the function the reload builds: a lazy instance re-evaluates the file, so a deleted `name` or `length` is back on the fresh function, as it is on any freshly created function, while eager mode keeps the delete. A reload by path rebuilds only what loading that path builds (see the paragraph after the resolution order list under [`api.slothlet.api.reload()`](#apislothletapireload)), so the files it does not read keep their nodes, and what was changed on them at runtime. A member a module created at runtime stays that module's, so the permission system still answers for it as before the reload. A member defined at runtime keeps the attributes it was defined with: a read-only one stays read-only, and one that does not list stays out of the listing. Members keep their places in a node's listing, whether they were assigned or defined. Only [`restart()`](#apislothletrestart) throws runtime writes away.

One case changes the reference at a path: a plain namespace that an `add()`, `reload()` or `remove()` makes callable (a later module's default export flattens onto it). A proxy's callability is fixed when it is created, so `api.<path>` gets a new, callable proxy; a reference taken before keeps reading, writing and enumerating the same namespace but stays non-callable. Re-read `api.<path>` to call it. See [O09](API-RULES/API-COLLISION-CONDITIONS.md#o09-namespace-vs-callable--callable-wins).

A reload keeps a held reference the same object as long as the node keeps its kind. When the reload changes what the node is (a folder gains a default export and becomes callable, or loses it, or a flatten rule turns on or off), the node gets a new reference, as an `add()` that makes a namespace callable does (O09). A reference held from before keeps reading, writing and listing the node and follows the fresh code, but it is not `===` to the new one and keeps its old callability. Re-read the path:

```js
const tools = api.tools; // tools/ is a namespace
// tools/tools.mjs gains `export default function tools() {}`
await api.slothlet.api.reload("tools");
tools === api.tools; // false: api.tools is callable now
typeof tools.helper; // still works through the old reference
api.tools(); // call through a fresh read
```

---

## ESM / CJS Cache Busting

Slothlet forces fresh module loading on every rebuild rather than serving cached imports:

**CommonJS** (`.cjs`, and `.js` files Node treats as CommonJS): each CommonJS leaf is loaded with its own `require.cache` entry cleared, so every instance and every reload gets a fresh module scope. The relative helpers it `require()`s come from a private cache per instance (see below).

**ESM**: A reload timestamp (`&_reload=…`) is appended to the cache-busted import path, causing Node's ESM loader to treat it as a new module specifier and re-execute the file. Bare package imports are not reloaded.

**Helpers** (relative / `file:` modules a leaf imports or requires) are one copy per instance, not per reload. A partial reload — `api.slothlet.api.reload()`, `api.slothlet.api.reload(path)`, or a reload by moduleID — re-imports the reloaded leaves against the instance's existing helper copy, so helper state is preserved and reloaded leaves keep sharing it with the rest of the instance. A full reload, `api.slothlet.reload()`, rotates the instance ID and gives every leaf one fresh helper copy. The new ID is `<id>_reload_<time>_<random>`, with a random part no code in the process can work out ahead of time, and it is claimed before the old one is let go: in the unlikely case it cannot be claimed, the reload fails with `INSTANCE_ID_IN_USE` and the instance stays on its current ID, still working. **Edits to helper code need a full reload** (a changed TypeScript helper is the exception: it is re-transpiled to a new cache file). See [MODULE-STRUCTURE.md → Helper Modules Are Per Instance](MODULE-STRUCTURE.md#helper-modules-are-per-instance).

**Adding a removed module again** works the same way. An `add()` under a moduleID that was added before and has since been removed (no mount of it is left) imports its files with a reload stamp, so it runs the code on disk now and each file's top level runs again; without it Node's cache would serve the import of the removed module. A first `add()` is a plain import, and an `add()` under a moduleID that still has a live mount (the same module mounted at a second path) is not imported again, so a live module never gets a second copy. The same rules as a partial reload apply to helpers: the instance's helper copy is kept. A path added again under a new moduleID is imported under that moduleID's own URL, so it is fresh as well.

So a reload works as a hot-reload trigger: after editing a file of the base modules call `api.slothlet.api.reload()`, after editing an added module's file reload it by path or moduleID, and after editing a helper call `api.slothlet.reload()`.

---

## Operation History and Replay

Every `api.slothlet.api.add()` and `api.slothlet.api.remove()` call is recorded in the instance's operation history in chronological order. The instance reload, `api.slothlet.reload()`, rebuilds the instance from disk — every file is read again — and then replays that history in order. With `{ instance: "keep" }` the reload keeps the instance ID instead of rotating it. ES module files and helpers that were already imported are not read again: an edit to a loaded file keeps its old answer and a file that no longer loads is not reported (in lazy mode this is the files that were loaded; a file never loaded is read fresh at its first access). A CommonJS file is read again by this reload too, so its edit shows, and it is reported when it no longer loads while its old copy keeps answering.

```javascript
const api = await slothlet({ base: "./api" });

await api.slothlet.api.add("plugins", "./plugins", { id: "core-plugins" });
await api.slothlet.api.add("tools", "./tools");

// Rebuilds the instance and replays both add() calls
await api.slothlet.reload();

// api.plugins and api.tools are still present after reload
```

A base reload — `api.slothlet.api.reload()` with no argument or `"."` — is different: it rebuilds the initially-loaded base modules only, and a module added at runtime stays mounted as it is; the base reload does not read the added module's files again. Because of that, `api.plugins` keeps answering with what it answered before the reload, and an edit to a file **already loaded** shows up only in a reload that reads them again: a reload by the module's path (`api.slothlet.api.reload("plugins")`), a reload by its moduleID (`api.slothlet.api.reload("core-plugins")`), or the instance reload `api.slothlet.reload()`. Each of those re-imports the added module's files, and a file that no longer loads is reported with the load failure's coded error (`MODULE_IMPORT_FAILED`, or `MODULE_THENABLE_EXPORT` for a callable `then` export) instead of being kept in silence. In eager mode the reload itself rejects with that error and the added module keeps its old copy, so `api.plugins` still answers as before. In lazy mode the module's top-level files are re-read by the reload the same way, but a file in a subfolder is only read when it is first needed: the reload resolves, and the failure reports at the first access into that file instead, with the old copy gone — the next call into it rejects with the same coded error.

The replay reproduces the full runtime state, including operations that are not plain path adds:

- **Scoped removals** (`remove(apiPath, id)`) are recorded with their module id and replayed as the two-argument form, so a scoped removal stays applied after `api.slothlet.reload()` instead of the module reappearing. A module's id survives an instance reload — the `add` op records `options.id` and it is reused on re-add — which is what lets the scoped remove resolve the same module on replay.
- **Synthetic / in-memory adds** (an inline function, an export map, or the `{ exports, … }` shorthand) record their original inline value as the replay source, so `api.slothlet.reload()` re-runs the identical synthetic add; the mount is not lost on a base reload and stays removable by its `moduleID` afterward.

Targeted reloads (by path or moduleID) do not replay operation history - they operate on the existing namespace tree in-place. A reload by moduleID rebuilds that module's cache entry; a reload by path inside a module reads again only what loading that path builds (see the paragraph after the resolution order list under [`api.slothlet.api.reload()`](#apislothletapireload)), and nothing else of the module is read again.

---

## Module Ownership (moduleID)

Every module mounted via `add()` is tracked by a `moduleID`. If you don't provide one, slothlet generates a stable ID from the apiPath and resolved folder path.

A `moduleID` may contain **any character** — `:`, `/`, `.`, `-`, and so on all round-trip through `add` / `leaves` / `remove` / `reload`, so a namespaced convention like `vine:abc` or `plugin:opensearch:v1` is safe. Internally slothlet joins the id and its apiPath into a composite metadata key using a **reserved multi-character token** (`__slothlet_sep__`), not `:`, and stores the raw base id verbatim — so no ordinary character collides with the delimiter. The one token a `moduleID` (or an `apiPath`) may **not** contain is that reserved separator: `add()` refuses it up front with a named error (`MODULE_ID_RESERVED_SEPARATOR` for a supplied or auto-generated id, `API_PATH_INVALID` for an apiPath).

Ownership is **stack-based**: each API path maintains a history of which modules have written to it. Removing a module automatically rolls back to the previous owner for all paths it touched, and the node reads as it read before the removed module's add. It stands on the last remaining add that put a node of its own there in place of the one standing (a forced add, a `replace` add, or a `merge-replace` add that brought a function onto a node with one), or else on the node the first add made: the members of every remaining add from that one on are merged in, and the node answers with the function those adds left it (a merging add's function never takes the slot of one already there). What code wrote onto a node a forced or `replace` add took the place of is off the api with that node while the add stands. What code wrote onto those nodes comes back with each member's own descriptor, so a member that does not list, a read-only one and an accessor stay as they were defined, and a reload after the removal keeps them. A write stays with the module whose node it was made on: removing that module takes the write off with its node, whichever module is removed first. A member a module's code created goes with that module the same way, an accessor its code defined on a node included. Members come back in the places they held in the node's listing. Removing a module whose node a later module replaced leaves that later module's node as it is: what the nodes below it held comes back only when the later module is removed.

```javascript
// Two modules coexist at peer namespaces
await api.slothlet.api.add("plugins.auth", "./auth", { id: "auth-module" });
await api.slothlet.api.add("plugins.billing", "./billing", { id: "billing-module" });

// Reload only authentication
await api.slothlet.api.reload("auth-module");
// api.plugins.billing is unaffected

// Remove billing - rolls back to previous owner of plugins.billing paths
await api.slothlet.api.remove("billing-module");
```

You can inspect ownership at runtime when `diagnostics: true`:

```javascript
const api = await slothlet({ base: "./api", diagnostics: true });
api.slothlet.diag.owner.get("plugins.auth");
// Set { "auth-module" }
```

See [CONFIGURATION.md](CONFIGURATION.md#the-apislothletdiag-namespace) for the full `diag.owner` API.

---

## Calls During a Full Reload, and After One Fails

A full reload (`api.slothlet.reload()`) builds its new copy to the side and swaps it in at the end. Until the swap, every call (from the host or from module code, synchronous or after an `await`, through `self` or not, a call already in flight and work a module left behind: a timer, a listener, a promise chain) is answered by the copy the instance has, with everything that copy has: its permission rules, mode, policy and seal, its principals, its hooks, its metadata, its ownership and its api tree. Nothing of the half-built copy is reachable meanwhile. A change a call makes while the reload builds (`rules.add()`, `control.mode()`, `hook.on()`, `metadata.set()`, an `add()` or `remove()`) is made to the instance, and the new copy takes it at the swap. At the swap everything moves to the new copy at once. A call made while the reload builds keeps the `context` of the `run()` / `scope()` it was made in, its code is still its module's (`metadata.self()` names its leaf, and the permission system checks it as that leaf), on both runtimes.

A `run()` / `scope()` keeps the copy it started with after the swap too. Its calls (synchronous, after an `await`, through `self`, and from work it left behind: a timer, a listener, a promise chain) are answered by the api tree, permission rules and mode, hooks and metadata the instance had when the run started, while calls made outside any run, and runs started after the swap, get the new copy. A nested run starts on the copy of the run it was opened in. Each run keeps the `context` it had: only the copy of the instance stays behind, not the run's values. In lazy mode, a node of the run's copy that was never loaded loads the file as it is when the run first reaches it, as that copy's files did: under the instance ID the copy was loaded under, so it shares the copy's other files rather than the new copy's.

A run also has its own copy of what it changes. The first time code in a run changes the permission rules or event rules, the mode, read gating or the seal, a principal, a hook, metadata (a node's or global), an event subscription (or the delivery strategy) or a lifecycle subscription, that part of the instance is copied into the run, and the change is made there: the instance, sibling runs and runs opened before never see it, and it is gone with the run. A nested run starts from its parent run's copy, and from then on neither one's changes reach the other. Changes the instance makes after a run started never reach that run, and neither does a `restart()`: a run open across it keeps the rules, hooks, metadata and subscriptions it had. A run that changes nothing costs nothing for this; a run's first change to one part costs a copy of that part. Revoking a principal's cached facts (`principal.invalidate`) is not a change a run keeps to itself: it drops them in the copy the caller is answered from, and a copy made later resolves them again.

The api tree is copied the same way. The first time code in a run changes the tree (`api.slothlet.api.add()`, `remove()` or `reload(path)`, a module mount through `api.slothlet.api.modules`), the run gets a copy of the tree it reads and the change is made there: the instance, sibling runs and runs opened before never see the module it adds or removes, and it is gone with the run. Once a run has a tree of its own, everything module code in it writes into the tree (`self.x = …`) lands in that tree too, and members it creates are owned by the module that created them, as on the instance. A change the host makes through `api` in such a run reaches the instance, as it does before the run has a tree of its own, and is made in the run's tree too, where the host's reads and calls through `api` answer from (see below). A nested run starts on its parent run's tree, and from then on neither one's changes reach the other. A change the instance makes to its tree after a run started (an `add()`, a `remove()`, a `restart()`) gives every run still reading the old tree a copy of its own first, so it never reaches them. A run open across a `restart()` keeps its whole copy, tree, handlers and modules alike, and keeps loading its lazy nodes under the instance ID it was loaded under.

A copy is built from the modules the copied tree uses, without running any of them again: each file comes from the URL the copied tree imported it from (a CommonJS file from the module the copied tree loaded), the `add()` / `remove()` history is replayed onto it, and what was written into the tree at runtime is written into the copy. A run still reads the values of the tree as of its start (see [What a run's snapshot covers](CONTEXT-PROPAGATION.md#what-a-runs-snapshot-covers-and-what-it-doesnt)): the copy shares the modules with the instance, and what the instance changes in them after the start is saved for the run before it changes. A module's own variables are the exception: a change the module's code makes through them in the run reaches the instance, as listed there. A node a run read before it got its own tree answers from the run's tree, at its path, as a node a `restart()` replaced does. The build announces nothing to lifecycle subscribers, since nothing new is loaded. A run that never changes its tree pays nothing for this; the first change costs a build of the tree from the modules already loaded.

Inside a run, `reload()`, `restart()` and `shutdown()` act on the run's copy and leave the instance as it is. `reload()` rebuilds the run's tree as a reload rebuilds the instance's: every file is read again (for the run only), the history is replayed, and the rules, hooks, metadata and event strategy carry over. What the tree held goes back on after, as on the instance: what was carried into it when it was made and what the run changed since, members, deletions and array changes alike. A `reload()` in a run that fails (a module of the run's copy refuses to load as it is read again) leaves the run on the copy and context it had, as a failed reload leaves the instance, and the instance's ID and context are never touched by it. `restart()` starts the run's copy over from the original config, announcing `restart` and `shutdown` to the run's lifecycle subscribers and `init` and `restarted` to its new copy's. `shutdown()` shuts the run's copy down: it clears the copy's ownership, versions, permission rules and event subscriptions, and stops it being loaded. A module's own `shutdown` routine and the root `shutdown` hook that `api.shutdown()` runs before it are module code, and run as any call of it would.

Until a run has a tree of its own, a write through `self` from the run stays in the run under the default `"full"` isolation, whose `self` of its own is taken as the run starts (and what it wrote goes into the run's tree once it has one), while under `isolation: "partial"` a synchronous `self.x = …` reaches the instance's tree (see [CONTEXT-PROPAGATION.md](CONTEXT-PROPAGATION.md#isolation-modes)). Inside a run `api` is the instance's api, in both isolation modes: any change made through `api` from such a run (a member set or defined on it, a deletion, `Object.freeze` and the other closings, `Object.setPrototypeOf`) reaches the instance's tree, and once the run has a tree of its own it is made at the same path of the run's tree too. A host that wants its own changes kept in the run makes them through the run's view, which [`run.self()` / `scope({ self: true })`](CONTEXT-PROPAGATION.md#apislothletcontextrunselfcontextdata-callback-args) hands its callback. A synchronous write the instance makes reaches the runs that read its tree.

A run's copy lives exactly as long as the run needs it: until the run's callback has settled and every piece of work the run began has finished. That work is a timer until it fires or is cleared (through the global clearing functions, the ones `node:timers` exports, `close()` or `[Symbol.dispose]()`, by the handle or by the id it gives as a number, `clearTimeout(+timer)`), an interval until it is cleared, an immediate, a microtask or a `process.nextTick()` callback until it has run, a `scheduler.postTask()` callback until it has run or its signal aborted it, a promise until it settles, a listener on an `EventEmitter` or an `EventTarget` until it is removed (a `once` listener until it has run, one given a `signal` until that aborts), an `on<event>` handler property until it is replaced or cleared, an observer (`MutationObserver`, `PerformanceObserver`, `ResizeObserver`, ...) from its first `observe()` until it is disconnected or has nothing left to observe (its callback runs in the run that constructed it, on either runtime), and a Node callback (`fs.readFile(file, cb)`, `dns.lookup(host, cb)`, ...) until it has been called. Work that such work begins while it runs counts too. Once the count reaches zero the copy is torn down, never in the middle of the work that finished it: on a later macrotask, or, for code that awaits runs one after another without letting a macrotask pass, on a microtask once a batch of later runs has finished too, so such a loop keeps a bounded number of finished copies however many runs it makes. Its forked parts go, its own api tree goes with what goes with it (its ownership, versions and event subscriptions, and the modules mounted only in it), and a node of that tree still held somewhere answers from the instance's tree at its path, the copy it read through to goes when it was the last run reading it, and with it the import scope of an instance ID a reload left behind, which a kept copy holds until then. A value a run hands out through the runtime `context` export does not keep its copy: code reached that way after the copy is torn down answers from the instance. `shutdown()` tears down every copy still kept. Work that can no longer run counts as finished once it is garbage collected: a promise nobody can settle any more, a listener or handler left on an emitter or target that is itself collected, an observer collected while it observes. Work that is still reachable and never finishes keeps the copy, by design: a listener left on an emitter that lives on, an interval never cleared, a pending promise someone can still settle, so the copy stays until that work ends or the instance shuts down.

A reload replaces what a module's earlier load made: the functions its code created and, on the async runtime, the store that code ran in. Call that the replaced generation. What holds it is the same work a run's copy lives by: a call still in flight, a timer, an interval or an immediate, a listener, a pinned resource or snapshot, a promise the load's own code made, and the work any of those starts while it runs — an interval whose callback ends it and arms the next one, a promise counted toward the generation whose reaction registers a listener, a callback the load pinned that starts a timer of its own. Once nothing of the generation holds on any more, it drains: at the reload's end if nothing held it then, otherwise when the last holder ends, on a later macrotask — never in the middle of the work that finished it. A reload that fails replaces nothing and drains nothing.

Some holders slothlet cannot see. A closure only the host keeps (one stored on `globalThis`, or held by a host object), a server handler the host registered, a `MessageChannel` port: none is a holder slothlet counts, so none delays the drain of what slothlet does count. A handler the host holds keeps working as the code the old load made, with the context it had.

One full reload runs at a time: a `reload()` asked for while another builds starts once that one has finished, and so do `shutdown()` and `restart()`. A `reload()` asked for by the build itself (a startup routine of the new copy, or a module's code while it loads) is refused with `RELOAD_IN_PROGRESS`, as it could never start.

The build is told apart from everything else by an `AsyncLocalStorage`. A host with none (a browser) cannot keep the two apart, so there calls made while the reload builds reach the new copy's components: before any module of the new copy loads, those take the permission rules, mode and policy, the principals, the hooks, the metadata and the event-delivery strategy the instance has, so a call is held to the same rules and hooks as before. The seal goes back on at the end of the reload there (the replayed `add()` history registers rules of its own), and a call made meanwhile reaches the api tree as the build has it. Once the reload is done, a run opened before it keeps the copy the instance had before it, as above. A change the host makes through `api` in that run is made in the run's copy and reaches the instance's tree too, at the same path, when the instance's tree holds that path, whether the run reads the tree it kept or one it made itself with an `add()`, `remove()` or `reload(path)` of its own. Only a change through the host's `api` does: a change made through the run's view (the run's `self`, or the view [`run.self()` / `scope({ self: true })`](CONTEXT-PROPAGATION.md#apislothletcontextrunselfcontextdata-callback-args) hands its callback) stays in the run.

A full reload that fails leaves the instance as it was. Whether it fails before the new ID's context exists (the ID cannot be claimed, the context cannot be set up) or while the new copy loads (a module throws), every call keeps answering from the copy the instance had, with the hooks, metadata, permission rules and `add()` / `remove()` history it had, and the error propagates from `reload()`. A later reload that succeeds switches to the new copy, and `shutdown()` cleans up either way.

---

## `api.slothlet.restart()`

`api.slothlet.reload()` is deliberately **not** a clean slate: it keeps references, replays the runtime `add()` / `remove()` history, and keeps hooks, runtime permission rules, metadata and runtime assignments. `restart()` is the opposite — it behaves exactly as if the instance were created again from the `slothlet({...})` call that made it, but behind the same `api` reference.

```javascript
const api = await slothlet({ base: "./api" });

api.conn.handlers = { onSend }; // runtime assignment
await api.slothlet.api.add("plugins", "./plugins");

await api.slothlet.reload(); // api.conn.handlers and api.plugins are still there
await api.slothlet.restart(); // both gone — the instance is back to its original config
```

A restart:

1. emits `restart` on the old instance,
2. shuts the old instance down through the normal teardown path — `mode: "shutdown"` routines, the root `shutdown` hook, then the internal teardown (emits `shutdown`; clears the context store, ownership, the permission / version / event managers, the old instance's hold on the patched built-ins, and the TypeScript transform cache; the restart keeps those built-ins patched until the new instance has loaded, see [LIFECYCLE.md](LIFECYCLE.md#instance-events)),
3. builds a **new instance** from the **original config** under a new instance ID — every module is imported fresh (cache-busted), so module-scope state starts over — and emits `init` on it,
4. swaps it in behind the existing `api` root proxy, re-points held references, and emits `restarted`.

See [LIFECYCLE.md](LIFECYCLE.md#instance-events) for the four events and who receives them.

On a lazy api the rebuilt instance starts with nothing loaded, as a fresh lazy instance does. A synchronous read of a member that has not loaded yet gets the stand-in for it (see [LIFECYCLE.md](LIFECYCLE.md#changes-before-a-node-loads)), not its value, and starts the load. Every read made before the load finishes gets the stand-in too, in the same tick or after a microtask. Once the load has finished, reads give the value, and an awaited read (`await api.data.obj`) waits for it. A `restart()` in a `run()` / `scope()` rebuilds the run's copy the same way.

### Reload vs restart

|                                                   | full reload (`api.slothlet.reload()`)                                                              | `restart()`                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Rebuilds from                                     | the current config                                                                                 | the **original** `slothlet({...})` config               |
| Module-scope state                                | fresh (modules re-imported)                                                                        | fresh (modules re-imported)                             |
| Runtime `add()` / `remove()` history              | replayed                                                                                           | **dropped**                                             |
| Runtime hooks (`hook.on`)                         | kept                                                                                               | **dropped**                                             |
| Runtime permission rules, event rules, principals | replayed                                                                                           | **dropped** (config-declared rules re-applied)          |
| Runtime event subscriptions (`event.on`)          | dropped                                                                                            | **dropped**                                             |
| Runtime lifecycle subscribers (`lifecycle.on`)    | dropped                                                                                            | **dropped** (config `lifecycle` handlers re-subscribed) |
| User metadata (`metadata.set` / `global`)         | kept                                                                                               | **dropped** (config `metadata` re-applied)              |
| Runtime assignments (`api.x = …`, `self.x = …`)   | kept                                                                                               | **dropped**                                             |
| `control.seal()`                                  | preserved                                                                                          | **dropped** — the new instance starts unsealed          |
| `api.slothlet.env` snapshot                       | kept                                                                                               | re-captured (a new instance)                            |
| Instance ID                                       | rotated (`<id>_reload_<ts>_<random>`)                                                              | new                                                     |
| Code the replaced modules handed out              | acts on the reloaded instance                                                                      | refused while the permission system is on (below)       |
| `api` reference                                   | preserved                                                                                          | preserved                                               |
| Held child references (`const conn = api.conn`)   | see [Reference Preservation](#reference-preservation)                                              | re-pointed to the new instance's node at the same path  |
| Lifecycle events                                  | `impl:changed` per replaced leaf; `init` (`reload: true`) when it brings back a shut-down instance | `restart` → `shutdown` → `init` → `restarted`           |
| Gated by                                          | `api.mutations.reload`                                                                             | `api.mutations.reload`                                  |

### The original config

The config object passed to `slothlet()` is snapshotted when the instance is created: plain objects and arrays are copied (and the copy frozen), so mutating your own options object afterwards does not change what a restart rebuilds from. Functions, class instances and other non-plain values are kept as passed, and the top-level `reference` and `context` objects are kept by identity — they are your live objects, handed to the new instance just as the original call handed them over. A relative `base` stays resolved against the file that made the original `slothlet()` call, not against the caller of `restart()`.

### Held references

The `api` root keeps working unchanged. A reference to anything below it — `const conn = api.conn`, `const add = api.math.add` — is re-pointed: from the moment the swap completes, every operation on it (property reads and writes, calls, `in`, key enumeration) is forwarded to the node at the **same path** in the new instance, resolved afresh on each use, so the reference keeps following any number of restarts. The resolution is ordinary property access from the root, with the same lazy materialization and the same read-level permission gate as re-reading `api.<path>` would have.

If the path no longer exists after the restart — typically a mount made at runtime with `add()`, which a restart does not replay — using the reference throws `RESTART_REFERENCE_UNRESOLVED`:

```javascript
await api.slothlet.api.add("plugin", "./plugin");
const plugin = api.plugin;

await api.slothlet.restart();
plugin.ping(); // throws SlothletError RESTART_REFERENCE_UNRESOLVED ('plugin' no longer exists)
```

A held reference keeps the `typeof` it had when it was taken (a proxy's callability is fixed at creation), so a path that changed from a namespace object to a function across the restart is best re-read from `api`.

### Code the replaced modules handed out

A restart starts the instance over, so the modules it replaced own nothing afterwards. With the permission system on, everything their code does through `self` after the restart is refused (`PERMISSION_DENIED`): a function, a bound function, a closure or the method of an object a module returned before the restart, and an `AsyncLocalStorage.snapshot()` its call took, whether the host runs it outside any call or inside a `run()` / `scope()` it opens. Read the member again from `api` (or a held reference, which is re-pointed) to reach the new instance's code. With the permission system off, such code keeps working and acts on the rebuilt instance, as code a reload replaced does. A `reload()` is not a restart: code its replaced copy handed out acts on the reloaded instance, with the permission system on or off.

A `restart()` called inside a `run()` / `scope()` starts the run's copy over, for that run alone, and the same holds there: in that run (and the runs opened in it afterwards), with the permission system on, code the modules of the run's replaced copy handed out before the restart is refused (a function, a bound function, an object's method or a snapshot, from an ES module or a CommonJS file alike), also when a module of the rebuilt copy calls it. With the permission system off it acts on the run's rebuilt copy. A `reload()` in a run keeps the run on the same instance: code made in the run before it keeps working with its definer's standing, also when it is passed into another module's call. The instance outside the run, and code its modules handed out, are not affected by either.

### Calls in flight and concurrent restarts

`restart()` does not wait for calls that are already running, and does not reject them: as with `reload()`, a call that began before the restart finishes on the old implementation (only in-flight lazy materializations are drained, by the teardown). A `self` lookup inside such a call reaches the new instance once the swap is complete. Calling `restart()` again while one is in progress returns the same promise — the two calls share one restart.

### Errors

- A throwing `mode: "shutdown"` routine or root `shutdown` hook does not stop the restart; the old instance is still torn down, the new one is built, and the error is re-thrown once `restarted` has been emitted.
- If building the new instance fails (for example a module that no longer parses), the old instance is already shut down and the error propagates; fix the cause and call `restart()` again — the original config is still retained. A `run()` / `scope()` open across the failed restart is refused as well, as after `shutdown()`: the copy it kept belongs to the instance that ended, so its modules' calls through `self` throw `CONTEXT_NOT_ACTIVE_SELF`.
- `restart()` throws `API_MUTATION_DISABLED` when `api.mutations.reload` is `false`.
- `restart()`, like `api.slothlet.reload()`, throws `API_ROOT_CLOSED` when the host has sealed, frozen or closed the api root to new members (`Object.seal(api)` and the like): a closed root keeps the members it holds, as a closed object does, so it cannot take the ones a rebuild makes. `api.slothlet.api.add()` of a new member at the root is refused the same way; members below the root still reload and take adds.

### Permissions and the seal

A restart is a fresh `slothlet({...})` call, and that includes the permission policy: the new instance has **exactly the rules declared in the original config** — every rule, event rule and principal added at runtime is gone — and it is **not sealed**, even if the old instance was. If the host relies on `control.seal()`, it seals the new instance again after the restart (for example from a config-declared `restarted` lifecycle handler, or after `await api.slothlet.restart()`).

Because a restart discards the runtime policy, **modules cannot call it by default**: a built-in rule denies `slothlet.restart` to every module, the same way `slothlet.permissions.control.**` is protected. Like every built-in rule, it applies only when the instance has a `permissions` config: with no `permissions` block the permission system is off, and modules can call `restart()` (as they can `reload()` and `shutdown()`). The host is never gated. To let a trusted module restart the instance, add an instance rule on the same exact target — it outranks the built-in:

```javascript
const api = await slothlet({
	base: "./api",
	permissions: { rules: [{ caller: "admin.**", target: "slothlet.restart", effect: "allow" }] }
});
```

See [PERMISSIONS.md](PERMISSIONS.md#restart--host-only-by-default).

---

## Lifecycle Events

The lifecycle system emits events for each wrapper impl change during mutations. Subscribe via `api.slothlet.lifecycle`:

```javascript
// Subscribe from the internal system - access via diagnostics or direct handler
const unsubscribe = api.slothlet.lifecycle.on("impl:changed", (data) => {
	console.log(`${data.apiPath} updated`, data.source, data.moduleID);
});

await api.slothlet.api.reload("plugins");

unsubscribe(); // clean up
```

| Event                   | Fires when                                                                     |
| ----------------------- | ------------------------------------------------------------------------------ |
| `impl:created`          | A new API path is registered for the first time                                |
| `impl:changed`          | An existing API path's implementation is replaced (reload, add with overwrite) |
| `impl:removed`          | An API path is deleted via `remove()`                                          |
| `materialized:complete` | A lazy-mode namespace finishes materializing after first access                |

Each event handler receives an object with:

- `apiPath` - dot-path of the affected API member
- `wrapper` - the wrapped leaf; read its implementation via `wrapper.____impl` (the raw `impl` field was removed in v3.16.x, #398)
- `source` - e.g. `"initial"`, `"hot-reload"`, `"lazy-materialization"` (see [LIFECYCLE.md](LIFECYCLE.md) for the full set)
- `moduleID` - the module identifier that triggered the event
- `filePath` - source file path (when available)

See [LIFECYCLE.md](LIFECYCLE.md) for the full lifecycle events reference.
