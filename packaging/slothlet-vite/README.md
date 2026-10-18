# @cldmv/slothlet-vite

The vite plugin for [`@cldmv/slothlet`](https://github.com/CLDMV/slothlet). It applies slothlet's per-instance module rules when your api's modules load through vite — under vitest, or through slothlet's `import` hook — where Node's loader hooks never see them.

## Install

```sh
npm install --save-dev @cldmv/slothlet-vite
```

```js
// vitest.config.mjs (or vite.config.mjs)
import { defineConfig } from "vitest/config";
import slothletVite from "@cldmv/slothlet-vite";

export default defineConfig({
	plugins: [slothletVite()]
});
```

## What it does

- **Helpers stay per instance.** A relative helper a leaf imports gets one copy per slothlet instance, as it does under Node, so module-level state never leaks between instances.
- **A leaf imported raw is gated like `self`.** When one file of an instance imports another leaf's file directly, it receives the leaf's exports through the same permission gate as `self.<path>`: the call runs through the api as the leaf, with hooks and context, gated as the importing file wherever the function is handed. Leaf files are not import targets; put code or state several files share in a helper outside the api folder.

Without the plugin, modules loaded through vite import each other raw: helpers are shared between instances and a raw import of a leaf skips the permission gate.

This package is built and published from the [slothlet](https://github.com/CLDMV/slothlet) repository in lockstep with `@cldmv/slothlet` — its version always matches the core release it pairs with, and it takes core as a peer within that major (`^<version>`). `vite` (6 or later) is an optional peer. The plugin applies to server (SSR) environments only; a client build is never served its shims.
