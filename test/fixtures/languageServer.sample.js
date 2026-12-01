"use strict";
// Synthetic stand-in for Antigravity's dist/languageServer.js (structure only).
Object.defineProperty(exports, "__esModule", { value: true });
const lsDefaults_1 = require("./lsDefaults");
async function startLanguageServer(port, csrf, options = {}) {
    return new Promise((resolve) => {
        const args = [
            ...(0, lsDefaults_1.baseLsArgs)({
                ideVersion: '1.0.0',
                httpsServerPort: port,
                appDataDir: 'antigravity',
            }),
            '--enable_sidecars',
        ];
        if (options.headless) {
            args.push('--headless');
        }
        resolve(args);
    });
}
exports.startLanguageServer = startLanguageServer;
