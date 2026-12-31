/** Allows tsx diagnostics to import modules that depend on `server-only`. */
// Synchronous preload: Node 24 provides the builtin module without an import race.
const Module = process.getBuiltinModule("node:module");
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "server-only") {
    return {};
  }
  return originalLoad.call(this, request, parent, isMain);
};
