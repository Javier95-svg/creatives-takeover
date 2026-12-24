import assert from "node:assert/strict";
import test from "node:test";

import { homeRoutePreloads, routePreloads } from "../scripts/generate-prerendered-pages.mjs";

// A trimmed Vite manifest: the entry shell, a lazy page with nested static
// imports, the lazy route frame, and an unrelated route.
const manifest = {
  "index.html": { file: "assets/index.js", isEntry: true, imports: ["_react-core.js"] },
  "_react-core.js": { file: "assets/react-core.js" },
  "src/pages/BuildPage.tsx": { file: "assets/BuildPage.js", isDynamicEntry: true, imports: ["_Navigation.js", "_react-core.js"] },
  "_Navigation.js": { file: "assets/Navigation.js", imports: ["_rocket.js", "_BuildPage.css"] },
  "_rocket.js": { file: "assets/rocket.js", imports: ["_Navigation.js"] },
  "_BuildPage.css": { file: "assets/BuildPage.css" },
  "src/components/WorkspaceRouteFrame.tsx": { file: "assets/WorkspaceRouteFrame.js", isDynamicEntry: true, imports: ["_rocket.js"] },
  "_Index.js": { file: "assets/Index.js", name: "Index", isDynamicEntry: true, imports: ["_react-core.js"] },
  "src/pages/Other.tsx": { file: "assets/Other.js", isDynamicEntry: true },
};

test("route preloads cover the whole static import graph of every source", () => {
  assert.deepEqual(
    routePreloads(manifest, ["src/pages/BuildPage.tsx", "src/components/WorkspaceRouteFrame.tsx"]).sort(),
    ["assets/BuildPage.js", "assets/Navigation.js", "assets/WorkspaceRouteFrame.js", "assets/rocket.js"],
  );
});

test("route preloads skip the shell, CSS, unrelated routes and unknown sources", () => {
  const files = routePreloads(manifest, ["src/pages/BuildPage.tsx", "src/pages/Missing.tsx"]);
  assert.ok(!files.includes("assets/react-core.js"));
  assert.ok(!files.includes("assets/BuildPage.css"));
  assert.ok(!files.includes("assets/Other.js"));
});

test("the homepage still finds its route by chunk name when Rollup merged it", () => {
  assert.deepEqual(homeRoutePreloads(manifest), ["assets/Index.js"]);
});
