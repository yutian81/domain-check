const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('preview skips saved domains, deduplicates input and reports failures', async () => {
    const calls = [];
    const context = vm.createContext({
        URL, AbortSignal,
        DOMAINS_API: '/api/domains',
        fetch: async url => {
            calls.push(url);
            if (url === '/api/domains') return Response.json([{ domain: 'SAVED.COM' }]);
            if (url.endsWith('/broken.net')) throw new Error('offline');
            return Response.json({ success: true, data: {
                expiryDate: '2027-01-02T01:02:03Z', registrar: 'Example', registrarUrl: 'https://example.org'
            } });
        },
    });
    const batchPath = 'frontend/src/09-batch-add.js';
    assert.ok(fs.existsSync(path.join(root, batchPath)), '批量预览模块尚未实现');
    vm.runInContext(read('frontend/src/01-utils.js') + '\n' + read(batchPath), context);
    const results = await context.previewBatchDomains('saved.com\r\nEXAMPLE.COM\nexample.com\nbroken.net\nsub.example.com\ninvalid');
    assert.deepEqual(calls, ['/api/domains', '/api/whois/example.com', '/api/whois/broken.net']);
    assert.deepEqual(Array.from(results, row => row.status), ['existing', 'ready', 'manual', 'manual', 'invalid']);
    assert.equal(results[1].expirationDate, '2027-01-02');
    assert.equal(results[1].systemURL, 'https://example.org/');
});

test('batch save skips duplicates and keeps going after a failed save', async () => {
    const writes = [];
    const context = vm.createContext({ URL, AbortSignal, DOMAINS_API: '/api/domains', fetch: async (url, options) => {
        assert.equal(url, '/api/domains?createOnly=1');
        const record = JSON.parse(options.body);
        writes.push(record);
        if (record.domain === 'signed-out.com') return new Response('<html>登录</html>');
        return Response.json({ success: true }, { status: { 'race.com': 409, 'failed.com': 500 }[record.domain] ?? 200 });
    } });
    const batchPath = 'frontend/src/09-batch-add.js';
    assert.ok(fs.existsSync(path.join(root, batchPath)), '批量保存模块尚未实现');
    vm.runInContext(read(batchPath), context);
    const records = ['race.com', 'failed.com', 'signed-out.com', 'saved.com'].map(domain => ({
        domain, expirationDate: '2027-01-02', system: 'Example', systemURL: 'https://example.org', status: 'ready'
    }));
    records.push({ domain: 'unresolved.com', status: 'manual' });
    await context.saveBatchDomains(records);
    assert.deepEqual(writes.map(record => record.domain), ['race.com', 'failed.com', 'signed-out.com', 'saved.com']);
    assert.deepEqual(records.map(record => record.status), ['existing', 'failed', 'failed', 'saved', 'manual']);
});

test('cancelling the preview aborts active lookups and prevents the next group', async () => {
    const controller = new AbortController();
    let lookups = 0;
    const context = vm.createContext({ URL, AbortSignal, DOMAINS_API: '/api/domains', fetch: (url, { signal }) => {
        if (url === '/api/domains') return Promise.resolve(Response.json([]));
        lookups++;
        return new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            if (lookups === 4) controller.abort();
        });
    } });
    vm.runInContext(read('frontend/src/01-utils.js') + '\n' + read('frontend/src/09-batch-add.js'), context);
    await assert.rejects(context.previewBatchDomains('one.com\ntwo.com\nthree.com\nfour.com\nfive.com', undefined,
        controller.signal), { name: 'AbortError' });
    assert.equal(lookups, 4);
});

test('admin template includes the batch dialog and generated script, public view omits the controls', () => {
    const context = vm.createContext({ Date });
    vm.runInContext(read('frontend/script.js').replace('export const', 'const'), context);
    vm.runInContext('const HTML_CSS = "";\n' + read('frontend/index.js')
        .replace(/^import .*;\r?$/gm, '').replace(/export /g, ''), context);
    const template = isAdmin => context.HTML_TEMPLATE('Test', '', '', '', '', '', isAdmin);
    const admin = template(true);
    assert.match(admin, /<button id="batchAddBtn"/);
    assert.match(admin, /<dialog id="batchAddDialog"/);
    assert.match(admin, /function initBatchAdd\(\)/);
    assert.doesNotMatch(template(false), /<(button|dialog) id="batchAdd/);
    for (const [, script] of admin.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(script);
});

test('create-only POST preserves an existing record and normal POST can edit it', async () => {
    const source = read('src/api/domains.js').replace(/^import .*;\r?$/gm, '').replace(/export /g, '');
    const context = vm.createContext({ URL, Response, console, isPrimaryDomain: () => true });
    vm.runInContext(source, context);
    const records = new Map([['domain:existing.com', { domain: 'existing.com', system: 'Original' }]]);
    const env = { DOMAIN_KV: {
        get: async key => records.get(key) ?? null,
        put: async (key, value) => records.set(key, JSON.parse(value)),
    } };
    const post = (domain, query = '') => context.onRequest({ env, request: new Request(`https://local.test/api/domains${query}`, {
        method: 'POST', body: JSON.stringify({ domain, system: 'Updated', expirationDate: '2027-01-02' }),
    }) });
    assert.equal((await post('existing.com', '?createOnly=1')).status, 409);
    assert.equal(records.get('domain:existing.com').system, 'Original');
    assert.equal((await post('new.com', '?createOnly=1')).status, 200);
    assert.equal((await post('existing.com')).status, 200);
    assert.equal(records.get('domain:existing.com').system, 'Updated');
});
