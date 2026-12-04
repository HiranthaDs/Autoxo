/* Public Google Visualization queries. Only the opened vehicle needs its gallery. */
const Catalog = (() => {
    const endpoint = 'https://docs.google.com/spreadsheets/d/1geEj9BBkh3oSGxlB691hK1OIhU_ZPNJxB_OyaKmTQ0Q/gviz/tq';
    const columns = 'A,B,C,D,E,F,G,H,I,J,K,L,M,O,AI,AK';
    const cache = new Map();
    const inFlight = new Map();
    const sold = "lower(AI) matches ' *sold *'";
    const active = "(AI is null or not (" + sold + "))";

    async function request(query, signal) {
        const params = new URLSearchParams({sheet: 'carsale', headers: '1', tqx: 'out:json', tq: query});
        for (let attempt = 0; attempt < 2; attempt++) {
            const timeout = AbortSignal.timeout(12000);
            const response = await fetch(endpoint + '?' + params, {
                signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
                credentials: 'omit'
            });
            if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
                await new Promise(resolve => setTimeout(resolve, 600 + Math.random() * 400));
                continue;
            }
            if (!response.ok) throw new Error('Inventory service returned ' + response.status);
            const body = await response.text();
            const prefix = 'google.visualization.Query.setResponse(';
            const start = body.indexOf(prefix);
            if (start < 0) throw new Error('Unexpected inventory response');
            const result = JSON.parse(body.slice(start + prefix.length, body.lastIndexOf(')')));
            if (result.status !== 'ok') throw new Error(result.errors?.[0]?.detailed_message || 'Inventory query failed');
            return result.table.rows.map(({c}) => Object.fromEntries(result.table.cols.map((col, i) => [
                col.label, String((col.id.startsWith('count-') ? c[i]?.v : c[i]?.f) ?? c[i]?.v ?? '').trim()
            ])));
        }
    }

    function read(query, signal) {
        const hit = cache.get(query);
        if (hit && hit.until > Date.now()) return Promise.resolve(hit.rows);
        if (!signal && inFlight.has(query)) return inFlight.get(query);
        const promise = request(query, signal).then(rows => {
            if (cache.size >= 40) cache.delete(cache.keys().next().value);
            cache.set(query, {rows, until: Date.now() + 60000});
            return rows;
        });
        if (!signal) {
            inFlight.set(query, promise);
            promise.then(() => inFlight.delete(query), () => inFlight.delete(query));
        }
        return promise;
    }

    // Hex-encode punctuation so a value is literal in both the query string and regex.
    function literal(value) {
        return Array.from(value.toLowerCase(), char => /[a-z0-9 ]/.test(char) || char.codePointAt(0) > 127
            ? char : '\\x' + char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    }
    function conditions(brand, status) {
        const terms = ['AK is not null'];
        if (brand !== 'all') terms.push("lower(A) matches ' *" + literal(brand) + " *'");
        if (status === 'new' || status === 'used') terms.push("lower(K) matches ' *" + status + " *'", active);
        if (status === 'pending') terms.push("lower(AI) matches ' *pending *'");
        if (status === 'japan auction') terms.push("lower(AI) contains 'japan'");
        if (status === 'imports') terms.push("(lower(AI) contains 'japan' or lower(AI) matches ' *pending *')");
        return terms.join(' and ');
    }

    function batch(where, offset, size, signal) {
        return read('select ' + columns + ' where ' + where + ' order by AK desc limit ' + size + ' offset ' + offset, signal);
    }

    async function page({brand = 'all', status = 'all', number = 1, size = 12} = {}) {
        const where = conditions(brand, status.toLowerCase());
        // Fetch page one while Google computes the small status summary.
        const countQuery = "select AI,count(AK) where " + where + " group by AI label count(AK) 'count'";
        const requested = Math.max(1, Math.trunc(Number(number)) || 1);
        const [counts, firstPage] = await Promise.all([
            read(countQuery), requested === 1 ? batch(where + ' and ' + active, 0, size) : null
        ]);
        const total = counts.reduce((n, group) => n + Number(group.count), 0);
        const available = counts.reduce((n, group) => n + (group.availability.toLowerCase() === 'sold' ? 0 : Number(group.count)), 0);
        const pages = Math.max(1, Math.ceil(total / size));
        const current = Math.min(pages, requested);
        const offset = (current - 1) * size;
        const first = Math.min(size, Math.max(0, available - offset));
        const second = Math.min(size - first, Math.max(0, total - Math.max(available, offset)));
        const parts = await Promise.all([
            firstPage ?? (first ? batch(where + ' and ' + active, offset, first) : []),
            second ? batch(where + ' and ' + sold, Math.max(0, offset - available), second) : []
        ]);
        return {rows: await fillDisplayValues(parts.flat()), total, pages, current};
    }

    async function brands() {
        const groups = await read('select A,count(AK) where AK is not null and A is not null group by A order by count(AK) desc limit 200');
        return [...new Set(groups.map(row => row.brand.toUpperCase()))].sort();
    }
    const slug = car => [car.brand, car.model, car.year, car.ID].join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const source = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRGPKKamkASSw_G9ojfqzti7LjdcdESVI1mbEXqiJ24uYvSVkPc6LpgCUfbOZixYy9gGJkvDdQHIHQ8/pub?output=csv';
    const indexes = new Map();
    function indexFile(name) {
        if (!indexes.has(name)) {
            if (indexes.size >= 24) indexes.delete(indexes.keys().next().value);
            const promise = fetch('inventory-index/' + name + '.json', {signal: AbortSignal.timeout(3500)})
                .then(response => {
                    if (!response.ok) throw new Error('Index unavailable');
                    return response.json();
                }).catch(error => { indexes.delete(name); throw error; });
            indexes.set(name, promise);
        }
        return indexes.get(name);
    }
    async function rowHint(id) {
        const {bounds} = await indexFile('index');
        let low = 0, high = bounds.length;
        while (low < high) {
            const mid = Math.floor((low + high) / 2);
            if (bounds[mid] < id) low = mid + 1;
            else high = mid;
        }
        if (low === bounds.length) return null;
        return (await indexFile('rows-' + low))[id];
    }
    async function fillDisplayValues(rows) {
        await Promise.all(rows.map(async car => {
            if (car.engine_capacity_cc && car.year && car.price && car.mileage_km) return;
            try {
                const extra = (await rowHint(car.ID))?.[1] || {};
                for (const [field, value] of Object.entries(extra)) {
                    if (!car[field]) car[field] = value;
                }
            } catch { /* The live query remains usable while the discovery index refreshes. */ }
        }));
        return rows;
    }
    async function detail(value) {
        const id = value.match(/-(\d{1,16})$/)?.[1];
        if (!id) return null;
        try {
            const hint = await rowHint(id);
            if (hint) {
                const rows = await SheetData.range(source, 'A' + hint[0] + ':AK' + hint[0]);
                if (rows.length) {
                    const {headers} = await indexFile('index');
                    const car = SheetData.record(headers, rows[0]);
                    // A sort, insertion or deletion can move a row between index refreshes.
                    if (car.ID === id && slug(car) === value) return car;
                }
            }
        } catch { /* Query by stable ID if the published export or local hint is unavailable. */ }
        const rows = await read('select * where AK = ' + id + ' limit 1');
        const car = rows.find(row => slug(row) === value);
        if (car) await fillDisplayValues([car]);
        return car || null;
    }
    async function search(value, signal) {
        const terms = value.trim().toLowerCase().slice(0, 80).split(/\s+/).filter(Boolean);
        const fields = ['lower(A)', 'lower(B)', 'lower(C)', 'E', 'lower(H)', 'J', 'lower(K)', 'lower(AI)'];
        const makes = await brands().catch(() => []);
        const predicates = terms.map(term => {
            const pattern = " matches '.*" + literal(term) + ".*'";
            const matches = fields.map(field => field + pattern);
            const make = makes.find(brand => term.length > brand.length && term.startsWith(brand.toLowerCase()));
            if (make) {
                matches.push("(lower(A) matches ' *" + literal(make) + " *' and lower(B) matches ' *" +
                    literal(term.slice(make.length)) + ".*')");
            }
            return '(' + matches.join(' or ') + ')';
        });
        return batch(['AK is not null', ...predicates].join(' and '), 0, 5, signal);
    }

    function bindSearch(input, popup, render) {
        if (!input || !popup) return;
        let timer, controller;
        function close() {
            clearTimeout(timer);
            controller?.abort();
            popup.classList.add('hidden');
        }
        input.addEventListener('input', () => {
            close();
            const value = input.value.trim();
            if (value.length < 2) return;
            controller = new AbortController();
            const {signal} = controller;
            timer = setTimeout(async () => {
                try {
                    const rows = await search(value, signal);
                    if (!signal.aborted) render(rows, popup);
                } catch (error) {
                    if (!signal.aborted) {
                        popup.textContent = 'Search is temporarily unavailable. Please try again.';
                        popup.classList.remove('hidden');
                    }
                }
            }, 230);
        });
        document.addEventListener('click', event => {
            if (!input.contains(event.target) && !popup.contains(event.target)) close();
        });
    }
    function ready() {
        document.getElementById('loading-screen')?.remove();
    }
    function error(container, retry, savedPreview = false) {
        const button = document.createElement('button');
        button.textContent = savedPreview ? 'Showing saved listings. Retry live availability' : 'Unable to load vehicles. Try again';
        button.className = 'col-span-full p-8 text-center font-bold';
        button.onclick = retry;
        if (savedPreview) container.prepend(button);
        else container.replaceChildren(button);
    }
    async function adminPage(number) {
        const offset = (number - 1) * 24;
        const rows = await batch('AK is not null', offset, 25);
        const data = rows.slice(0, 24).map(car => ({
            ...car, id: car.ID, detailSlug: slug(car)
        }));
        return {data, page: number, pages: number + (rows.length > 24 ? 1 : 0)};
    }
    async function adminDetail(summary) {
        if (!summary.detailSlug) return summary;
        const car = await detail(summary.detailSlug);
        if (!car) throw new Error('Vehicle no longer available');
        return {...car, id: car.ID, mileage: car.mileage_km, fuel: car.fuel_type, engine: car.engine_capacity_cc,
            images: Array.from({length: 20}, (_, index) => car['image' + (index + 1)]).filter(Boolean)};
    }
    function clearCache() { cache.clear(); indexes.clear(); }
    function preview() { return indexFile('preview'); }
    return {page, preview, brands, detail, slug, bindSearch, ready, error, adminPage, adminDetail, clearCache};
})();
