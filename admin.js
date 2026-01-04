document.addEventListener('DOMContentLoaded', () => {
    const itemsEl = document.getElementById('admin-items');
    const bundleEl = document.getElementById('admin-bundle');
    const searchEl = document.getElementById('admin-search');
    const categoryEl = document.getElementById('admin-category');
    const sourceEl = document.getElementById('admin-source');
    const exportBtn = document.getElementById('admin-export');
    const importBtn = document.getElementById('admin-import');
    const clearBtn = document.getElementById('admin-clear');
    const fileEl = document.getElementById('admin-file');

    /** @type {Record<string, {id: string, name: string, description?: string, image?: string, category?: string, kind: 'ingredient'|'crafted'}>} */
    const catalog = {};

    function normalizeText(value) {
        return String(value || '').toLowerCase();
    }

    function safeNumber(value, fallback = 0) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    function downloadJson(filename, obj) {
        const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function buildCatalog() {
        const ingredientsList = (typeof ingredients !== 'undefined' && Array.isArray(ingredients))
            ? ingredients
            : (Array.isArray(window.ingredients) ? window.ingredients : []);

        const recipesList = (typeof recipes !== 'undefined' && Array.isArray(recipes))
            ? recipes
            : (Array.isArray(window.recipes) ? window.recipes : []);

        // Ingredients
        if (Array.isArray(ingredientsList)) {
            ingredientsList.forEach(ing => {
                if (!ing || !ing.id) return;
                catalog[ing.id] = {
                    id: ing.id,
                    name: ing.name || ing.id,
                    description: ing.description || '',
                    image: ing.image || '',
                    category: Array.isArray(ing.category) ? ing.category.join(' ') : String(ing.category || ''),
                    kind: 'ingredient'
                };
            });
        }

        // Crafted items are represented by recipe.id (this is what the player inventory uses)
        if (Array.isArray(recipesList)) {
            recipesList.forEach(r => {
                if (!r || !r.id) return;
                const result = r.result || {};
                catalog[r.id] = {
                    id: r.id,
                    name: result.name || r.name || r.id,
                    description: result.description || '',
                    image: result.image || '',
                    category: 'crafted',
                    kind: 'crafted'
                };
            });
        }
    }

    /** @type {Record<string, number>} */
    let bundle = {};

    function addToBundle(id, amount = 1) {
        if (!id) return;
        bundle[id] = (bundle[id] || 0) + Math.max(1, safeNumber(amount, 1));
        renderBundle();
    }

    function removeFromBundle(id) {
        delete bundle[id];
        renderBundle();
    }

    function setBundleAmount(id, amount) {
        const n = safeNumber(amount, 0);
        if (n <= 0) {
            delete bundle[id];
        } else {
            bundle[id] = Math.floor(n);
        }
        renderBundle();
    }

    function renderBundle() {
        const ids = Object.keys(bundle).sort((a, b) => {
            const na = (catalog[a] && catalog[a].name) ? catalog[a].name : a;
            const nb = (catalog[b] && catalog[b].name) ? catalog[b].name : b;
            return String(na).localeCompare(String(nb));
        });

        if (ids.length === 0) {
            bundleEl.innerHTML = '<div class="small">No items yet. Click an item to add it.</div>';
            return;
        }

        bundleEl.innerHTML = '';
        ids.forEach(id => {
            const row = document.createElement('div');
            row.className = 'bundle-row';

            const label = document.createElement('div');
            const meta = catalog[id];
            label.innerHTML = `<div><strong>${(meta && meta.name) ? meta.name : id}</strong></div><div class="small">${id}</div>`;

            const qty = document.createElement('input');
            qty.type = 'number';
            qty.min = '1';
            qty.step = '1';
            qty.value = String(bundle[id]);
            qty.addEventListener('change', () => setBundleAmount(id, qty.value));

            const del = document.createElement('button');
            del.className = 'fancy-button';
            del.textContent = 'Remove';
            del.addEventListener('click', () => removeFromBundle(id));

            row.appendChild(label);
            row.appendChild(qty);
            row.appendChild(del);
            bundleEl.appendChild(row);
        });
    }

    function matchesFilters(item) {
        const q = normalizeText(searchEl.value);
        const category = String(categoryEl.value || 'all');
        const source = String(sourceEl.value || 'all');

        if (source === 'ingredients' && item.kind !== 'ingredient') return false;
        if (source === 'crafted' && item.kind !== 'crafted') return false;

        if (category !== 'all') {
            const cat = normalizeText(item.category || '');
            if (!cat.includes(normalizeText(category))) return false;
        }

        if (q) {
            const hay = `${normalizeText(item.name)} ${normalizeText(item.id)} ${normalizeText(item.description)}`;
            if (!hay.includes(q)) return false;
        }

        return true;
    }

    function renderCatalog() {
        const all = Object.values(catalog);
        const filtered = all.filter(matchesFilters).sort((a, b) => String(a.name).localeCompare(String(b.name)));

        itemsEl.innerHTML = '';
        if (filtered.length === 0) {
            itemsEl.innerHTML = '<div class="small">No matches.</div>';
            return;
        }

        filtered.forEach(item => {
            const card = document.createElement('div');
            card.className = 'item';

            const imgWrap = document.createElement('div');
            const img = document.createElement('img');
            img.alt = item.name;
            img.src = item.image || 'assets/images/placeholder.webp';
            img.onerror = function () {
                this.onerror = null;
                this.src = 'assets/images/placeholder.webp';
            };
            imgWrap.appendChild(img);

            const right = document.createElement('div');
            const title = document.createElement('h4');
            title.textContent = item.name;

            const meta = document.createElement('div');
            meta.className = 'meta';
            meta.textContent = `${item.kind} · ${item.id}`;

            const actions = document.createElement('div');
            actions.className = 'actions';

            const addBtn = document.createElement('button');
            addBtn.className = 'fancy-button';
            addBtn.textContent = 'Add';
            addBtn.addEventListener('click', () => addToBundle(item.id, 1));

            const add5Btn = document.createElement('button');
            add5Btn.className = 'fancy-button';
            add5Btn.textContent = '+5';
            add5Btn.addEventListener('click', () => addToBundle(item.id, 5));

            actions.appendChild(addBtn);
            actions.appendChild(add5Btn);

            right.appendChild(title);
            right.appendChild(meta);
            right.appendChild(actions);

            card.appendChild(imgWrap);
            card.appendChild(right);

            // Convenience: clicking the card adds 1
            card.addEventListener('dblclick', () => addToBundle(item.id, 1));

            itemsEl.appendChild(card);
        });
    }

    function exportBundle() {
        const items = Object.entries(bundle)
            .map(([id, amount]) => ({
                id,
                amount,
                kind: catalog[id] ? catalog[id].kind : undefined,
                name: catalog[id] ? catalog[id].name : undefined
            }))
            .sort((a, b) => String(a.id).localeCompare(String(b.id)));

        const payload = {
            type: 'crafting-tools-bundle',
            version: 1,
            createdAt: new Date().toISOString(),
            items
        };

        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        downloadJson(`crafting-tools-bundle-${stamp}.json`, payload);
    }

    function loadBundleJson(text) {
        const parsed = JSON.parse(text);
        if (!parsed || parsed.type !== 'crafting-tools-bundle' || !Array.isArray(parsed.items)) {
            throw new Error('Not a crafting-tools-bundle JSON');
        }

        const next = {};
        parsed.items.forEach(it => {
            if (!it || !it.id) return;
            const amt = safeNumber(it.amount, 0);
            if (amt <= 0) return;
            next[String(it.id)] = Math.floor(amt);
        });
        bundle = next;
        renderBundle();
        renderCatalog();
    }

    // Wire
    buildCatalog();
    renderCatalog();
    renderBundle();

    [searchEl, categoryEl, sourceEl].forEach(el => {
        el.addEventListener('input', renderCatalog);
        el.addEventListener('change', renderCatalog);
    });

    exportBtn.addEventListener('click', exportBundle);

    importBtn.addEventListener('click', () => fileEl.click());
    fileEl.addEventListener('change', async () => {
        const f = fileEl.files && fileEl.files[0];
        fileEl.value = '';
        if (!f) return;
        try {
            const text = await f.text();
            loadBundleJson(text);
        } catch (e) {
            alert(`Failed to load bundle: ${e && e.message ? e.message : e}`);
        }
    });

    clearBtn.addEventListener('click', () => {
        if (!confirm('Clear the current bundle list?')) return;
        bundle = {};
        renderBundle();
    });
});
