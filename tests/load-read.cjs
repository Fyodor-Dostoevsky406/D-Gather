const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const box = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'extension', 'read.js'), 'utf8'), box);
const m = box.module.exports;
module.exports = { flattenReddit: (x) => JSON.parse(JSON.stringify(m.flattenReddit(x))) };
