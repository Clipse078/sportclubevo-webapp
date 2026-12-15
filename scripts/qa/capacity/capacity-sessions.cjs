// Local test adapter only. No HTTP header or cookie ever becomes an identity.
if (process.env.VERCEL || process.argv[2] !== "--isolated-qa") throw Error("Local only");
const store = new (process.getBuiltinModule("node:async_hooks").AsyncLocalStorage)();
module.exports = { store, auth: async () => store.getStore() };
