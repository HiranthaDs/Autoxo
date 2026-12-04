class AdminInventory {
    constructor(endpoint, list, render) {
        this.endpoint = endpoint;
        this.list = list;
        this.render = render;
        this.page = 1;
        this.request = 0;
        this.legacy = false;
        this.nav = document.createElement('nav');
        this.nav.className = 'flex justify-center gap-4 mb-12';
        this.nav.setAttribute('aria-label', 'Inventory pages');
        list.after(this.nav);
    }

    refresh() {
        Catalog.clearCache();
        return this.load(this.page);
    }

    async load(number) {
        const request = ++this.request;
        this.nav.replaceChildren();
        this.list.textContent = 'Loading inventory…';
        try {
            let result;
            if (!this.legacy) {
                const url = new URL(this.endpoint);
                url.search = new URLSearchParams({action: 'readPage', page: number, limit: 24});
                const response = await fetch(url, {signal: AbortSignal.timeout(12000)});
                if (!response.ok) throw new Error('Admin service unavailable');
                if (response.headers.get('content-type')?.includes('application/json')) {
                    result = await response.json();
                    if (!Array.isArray(result.data) || !Number.isInteger(result.page)) throw new Error('Invalid page');
                } else {
                    // Older Apps Script deployments respond to unknown actions with their status text.
                    this.legacy = true;
                }
            }
            result ??= await Catalog.adminPage(number);
            if (request !== this.request) return;
            this.page = result.page;
            this.render(result.data);
            if (!result.data.length) this.list.textContent = 'No vehicles on this page.';
            if (this.page > 1) this.button('Previous page', this.page - 1);
            if (this.page < result.pages) this.button('Next page', this.page + 1);
        } catch {
            if (request !== this.request) return;
            this.list.textContent = 'Unable to load inventory.';
            this.button('Try again', number);
        }
    }

    button(label, page) {
        const button = document.createElement('button');
        button.textContent = label;
        button.className = 'rounded-full bg-white border px-4 py-2 text-sm font-semibold';
        button.onclick = () => this.load(page);
        this.nav.append(button);
    }
}
