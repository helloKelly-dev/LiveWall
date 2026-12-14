'use strict';

const fs = require('fs');
const crypto = require('crypto');

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
globalThis.CryptoJS = {
  MD5(value) {
    return {toString: () => crypto.createHash('md5').update(value).digest('hex')};
  },
};

// The function is supplied by Douyu's public page and changes periodically.
// Execute only that page-provided signer; the network request stays in Python.
eval(`${input.script}\nglobalThis.__douyuSign = ub98484234;`);
process.stdout.write(JSON.stringify({query: globalThis.__douyuSign(input.room, input.did, input.tt)}));
