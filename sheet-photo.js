// Every candidate is a representation of the file named by the sheet.
const SheetPhoto = (() => {
    const successful = new Map();
    const attempts = new WeakMap();

    function urls(input) {
        const raw = String(input || '').trim();
        if (!raw) return [];
        let url;
        try { url = new URL(raw, document.baseURI); } catch { return []; }
        if (!['https:', 'http:'].includes(url.protocol)) return [];
        const drive = ['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(url.hostname);
        const cdn = /^lh\d+\.googleusercontent\.com$/.test(url.hostname);
        const id = (drive || cdn) && (url.pathname.match(/\/d\/([A-Za-z0-9_-]+)(?:[=/]|$)/)?.[1] || url.searchParams.get('id'));
        if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return [url.href];
        const key = url.searchParams.get('resourcekey');
        const suffix = key ? '&resourcekey=' + encodeURIComponent(key) : '';
        const thumb = 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1600' + suffix;
        const direct = 'https://lh3.googleusercontent.com/d/' + id + '=w1600' +
            (key ? '?resourcekey=' + encodeURIComponent(key) : '');
        const original = 'https://drive.usercontent.google.com/download?export=view&id=' + id + suffix;
        const suppliedImage = cdn || /\/(?:thumbnail|uc|download)$/.test(url.pathname);
        return [...new Set([successful.get(raw), key ? thumb : direct, suppliedImage && url.href, thumb, direct, original].filter(Boolean))];
    }

    function escape(value) {
        return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function attributes(input) {
        const source = String(input || '').trim();
        const first = urls(source)[0];
        return first ? 'referrerpolicy="no-referrer" data-sheet-photo="' + escape(source) + '" src="' + escape(first) + '"' : '';
    }

    function set(img, input) {
        attempts.delete(img);
        delete img.dataset.photoFailed;
        const source = String(input || '').trim();
        img.dataset.sheetPhoto = source;
        img.referrerPolicy = 'no-referrer';
        img.alt = source ? 'Photo from the listing' : 'No photo supplied';
        const first = urls(source)[0];
        if (first) img.src = first;
        else img.removeAttribute('src');
    }

    document.addEventListener('load', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement) || !img.dataset.sheetPhoto || !img.naturalWidth) return;
        delete img.dataset.photoFailed;
        if (successful.size >= 160) successful.delete(successful.keys().next().value);
        successful.set(img.dataset.sheetPhoto, img.src);
        attempts.delete(img);
    }, true);

    document.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement) || !img.dataset.sheetPhoto || !img.getAttribute('src')) return;
        const source = img.dataset.sheetPhoto;
        const tried = attempts.get(img) || new Set();
        attempts.set(img, tried);
        tried.add(img.src);
        const next = urls(source).find(candidate => !tried.has(candidate));
        if (next) {
            img.src = next;
        } else if (!tried.has('retry')) {
            tried.add('retry');
            const failed = img.src;
            setTimeout(() => {
                if (img.isConnected && attempts.get(img) === tried && img.dataset.sheetPhoto === source && img.src === failed) {
                    img.src = urls(source)[0];
                }
            }, 1200);
        } else {
            img.alt = 'Original photo temporarily unavailable';
            img.dataset.photoFailed = 'true';
        }
    }, true);
    window.addEventListener('online', () => {
        document.querySelectorAll('img[data-sheet-photo][data-photo-failed]').forEach(img => {
            if (img.getAttribute('src')) set(img, img.dataset.sheetPhoto);
        });
    });
    return {attributes, set, first: input => urls(input)[0] || ''};
})();
