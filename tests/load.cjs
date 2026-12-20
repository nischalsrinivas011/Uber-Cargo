// Loads the browser scripts into Node (they attach to globalThis.UC).
const path = require('path');
const files = ['js/domain/config.js','js/domain/util.js','js/domain/eligibility.js','js/domain/pricing.js','js/domain/lifecycle.js','js/domain/matching.js','js/server/db.js','js/server/api.js','js/server/seed.js'];
for (const f of files) require(path.join(__dirname, '..', f));
module.exports = globalThis.UC;
