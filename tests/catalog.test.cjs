const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

function loadScript(file, name, globals) {
    return vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\n;' + name, {
        URLSearchParams, AbortSignal, URL, setTimeout, ...globals
    });
}

test('100,005 vehicles stay pageable across the available/sold boundary', async () => {
    const cars = Array.from({length: 100005}, (_, i) => ({
        ID: String(100005 - i), availability: i < 99998 ? 'Available' : 'Sold',
        engine_capacity_cc: '1000', price: '10000', mileage_km: '0', year: '2025'
    }));
    const transfers = [];
    async function fetch(url) {
        const query = new URL(url).searchParams.get('tq');
        let data;
        if (query.startsWith('select AI,count(AK)')) {
            data = [{availability: 'Available', count: 99998}, {availability: 'Sold', count: 7}];
        } else {
            const [, size, offset] = /limit (\d+) offset (\d+)$/.exec(query);
            const status = query.includes('not (') ? 'Available' : 'Sold';
            data = cars.filter(car => car.availability === status).slice(Number(offset), Number(offset) + Number(size));
            transfers.push(data.length);
        }
        const keys = Object.keys(data[0] || cars[0]);
        const table = {
            cols: keys.map(key => ({id: key === 'count' ? 'count-AK' : key, label: key})),
            rows: data.map(row => ({c: keys.map(key => ({v: row[key]}))}))
        };
        return {ok: true, text: async () => 'google.visualization.Query.setResponse(' + JSON.stringify({status: 'ok', table}) + ');'};
    }
    const catalog = loadScript('catalog.js', 'Catalog', {fetch});
    const first = await catalog.page();
    assert.equal(first.pages, 8334);
    assert.equal(first.rows.length, 12);
    assert.equal(first.rows[0].ID, '100005');
    const last = await catalog.page({number: 999999});
    assert.equal(last.current, 8334);
    assert.deepEqual(Array.from(last.rows, row => row.ID), ['9','8','7','6','5','4','3','2','1']);
    assert.deepEqual(transfers, [12, 2, 7]);
    await catalog.page({number: 8334});
    assert.deepEqual(transfers, [12, 2, 7]);
});

test('bounded CSV range preserves displayed values, escaped quotes and multiline cells', async () => {
    const sheet = loadScript('sheet-data.js', 'SheetData', {fetch: async url => {
        assert.equal(url.searchParams.get('range'), 'A33:D33');
        return new Response('12,"1000CC","7,250,000","First line\r\nSecond ""line"""\r\n', {headers:{'Content-Type':'text/csv'}});
    }});
    const [row] = await sheet.range('https://example.test/pub?output=csv', 'A33:D33');
    assert.deepEqual(Array.from(row), ['12', '1000CC', '7,250,000', 'First line\r\nSecond "line"']);
});

test('Apps Script reads only the requested rows for a large admin inventory', () => {
    const sheet = {getLastRow: () => 100006, getRange(start, col, count, width) {
        assert.deepEqual([start, col, count, width], [2, 1, 21, 37]);
        return {getValues: () => Array.from({length: count}, (_, i) => {
            const row = Array(37).fill(''); row[36] = start + i; return row;
        })};
    }};
    const read = loadScript('CODEGS.js', 'getSheetData', {
        SpreadsheetApp: {openById: () => ({getSheetByName: () => sheet})},
        ContentService: {MimeType:{JSON:'json'}, createTextOutput: value => ({setMimeType: () => JSON.parse(value)})}
    });
    const result = read({page: 999999, limit: 24});
    assert.equal(result.page, 4167);
    assert.equal(result.data.length, 21);
});
