// Published CSV ranges preserve displayed values, including quoted, multiline cells.
const SheetData = (() => {
    function parse(text) {
        const rows = [];
        let row = [], cell = '', quoted = false;
        for (let i = 0; i < text.length; i++) {
            const char = text[i];
            if (char === '"') {
                if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
                else quoted = !quoted;
            } else if (!quoted && char === ',') {
                row.push(cell.trim()); cell = '';
            } else if (!quoted && (char === '\n' || char === '\r')) {
                if (char === '\r' && text[i + 1] === '\n') i++;
                row.push(cell.trim()); rows.push(row);
                row = []; cell = '';
            } else cell += char;
        }
        if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
        return rows;
    }
    async function range(source, cells) {
        const url = new URL(source);
        url.searchParams.set('range', cells);
        const response = await fetch(url, {signal: AbortSignal.timeout(12000)});
        if (!response.ok || !response.headers.get('content-type')?.includes('csv')) {
            throw new Error('Sheet range unavailable');
        }
        return parse(await response.text());
    }
    const record = (headers, row) => Object.fromEntries(headers.map((key, i) => [key, row[i] || '']));

    // Keep one gallery page mounted. One look-ahead row determines whether Next exists.
    function gallery(source, lastColumn, slider, render, destroy) {
        const nav = document.createElement('nav');
        nav.setAttribute('aria-label', 'Gallery pages');
        nav.className = 'flex justify-center gap-4 py-3';
        slider.after(nav);
        const size = 24;
        let headers, version = 0;
        async function load(page) {
            const request = ++version;
            nav.replaceChildren();
            const first = 2 + (page - 1) * size;
            try {
                let rows;
                if (!headers && page === 1) {
                    rows = await range(source, 'A1:' + lastColumn + (first + size));
                    headers = rows.shift() || [];
                } else {
                    rows = await range(source, 'A' + first + ':' + lastColumn + (first + size));
                }
                if (request !== version) return;
                destroy();
                render(rows.slice(0, size).map(row => record(headers, row)));
                if (page > 1) button('Previous group', () => load(page - 1));
                if (rows.length > size) button('Next group', () => load(page + 1));
            } catch {
                if (request === version) button('Gallery unavailable. Try again', () => load(page));
            }
        }
        function button(label, click) {
            const item = document.createElement('button');
            item.className = 'border rounded-lg px-4 py-2 text-sm';
            item.textContent = label;
            item.onclick = click;
            nav.append(item);
        }
        load(1);
    }
    return {range, record, gallery};
})();
