"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LS_CLOUD_CODE_ENDPOINT = exports.LS_API_SERVER_URL = void 0;
exports.baseLsArgs = baseLsArgs;
exports.LS_API_SERVER_URL = 'https://generativelanguage.googleapis.com';
exports.LS_CLOUD_CODE_ENDPOINT = 'https://daily-cloudcode-pa.googleapis.com';
function baseLsArgs(opts) {
    return [
        '--standalone',
        '--https_server_port',
        String(opts.httpsServerPort),
        '--app_data_dir',
        opts.appDataDir,
        '--api_server_url',
        exports.LS_API_SERVER_URL,
        '--cloud_code_endpoint',
        exports.LS_CLOUD_CODE_ENDPOINT,
    ];
}
