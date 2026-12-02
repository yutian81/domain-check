// 09-batch-add.js — 管理页批量添加
function batchDate(value) {
    const date = String(value || '').match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
    if (!date) return '';
    const timestamp = Date.parse(date);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date ? date : '';
}

function batchWebURL(value) {
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || /["'<>]/.test(url.href)) return '';
        return url.href;
    } catch {
        return '';
    }
}

function canSaveBatchDomain(row) {
    return ['ready', 'manual', 'failed'].includes(row.status)
        && Boolean(batchDate(row.expirationDate) && (!row.registrationDate || batchDate(row.registrationDate))
            && (!row.needsRegistrationDate || row.registrationDate)
            && row.system?.trim() && !/[<>"']/.test(row.system) && batchWebURL(row.systemURL));
}

async function previewBatchDomains(input, onProgress = () => {}, signal) {
    const names = [...new Set(input.split(/\r?\n/).map(value => value.trim().toLowerCase()).filter(Boolean))];
    const requestSignal = () => {
        const timeout = AbortSignal.timeout(25000);
        return signal ? AbortSignal.any([signal, timeout]) : timeout;
    };
    const response = await fetch(DOMAINS_API, { cache: 'no-store', signal: requestSignal() });
    if (!response.ok || response.redirected) throw new Error('无法读取已有域名，请确认登录状态后重试。');
    const existing = new Set((await response.json()).map(record => record.domain.toLowerCase()));
    const results = [];

    async function lookupDomain(domain) {
        const row = { domain, status: 'manual' };
        if (existing.has(domain)) {
            row.status = 'existing';
        } else if (!isValidDomainFormat(domain)) {
            row.status = 'invalid';
        } else if (!isPrimaryDomain(domain)) {
            row.needsRegistrationDate = true;
            row.message = '请手动填写';
        } else {
            try {
                const lookup = await fetch(`/api/whois/${encodeURIComponent(domain)}`, { signal: requestSignal() });
                if (!lookup.ok) throw new Error();
                const { success, data } = await lookup.json();
                if (!success || !data) throw new Error();
                row.registrationDate = batchDate(data.creationDate);
                row.expirationDate = batchDate(data.expiryDate);
                row.system = data.registrar || '';
                row.systemURL = batchWebURL(data.registrarUrl);
                if (canSaveBatchDomain(row)) row.status = 'ready';
            } catch {
                row.message = '查询失败，请手动填写';
            }
        }
        return row;
    }

    const concurrency = 4;
    for (let i = 0; i < names.length; i += concurrency) {
        signal?.throwIfAborted();
        onProgress(i, names.length);
        results.push(...await Promise.all(names.slice(i, i + concurrency).map(lookupDomain)));
    }
    signal?.throwIfAborted();
    return results;
}

async function saveBatchDomains(records, onProgress = () => {}) {
    const pending = records.filter(canSaveBatchDomain);
    for (const [index, row] of pending.entries()) {
        onProgress(index + 1, pending.length);
        try {
            const response = await fetch(`${DOMAINS_API}?createOnly=1`, {
                method: 'POST',
                signal: AbortSignal.timeout(15000),
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    domain: row.domain,
                    expirationDate: row.expirationDate,
                    registrationDate: row.registrationDate || '',
                    system: row.system.trim(),
                    systemURL: batchWebURL(row.systemURL),
                }),
            });
            if (response.status === 409) row.status = 'existing';
            else if (response.ok && (await response.json()).success === true) row.status = 'saved';
            else row.status = 'failed';
        } catch {
            row.status = 'failed';
        }
    }
}

function initBatchAdd() {
    const get = id => document.getElementById(id);
    const dialog = get('batchAddDialog');
    const input = get('batchDomainInput');
    const preview = get('batchPreviewBtn');
    const save = get('batchSaveBtn');
    const close = get('batchCloseBtn');
    const results = get('batchResults');
    const tools = get('batchRegistrarTools');
    const status = get('batchStatus');
    const fields = [['registrationDate', '注册日', 'date'], ['expirationDate', '到期日', 'date'],
        ['system', '注册商', 'text'], ['systemURL', '注册商网址', 'url']];
    let rows = [];
    let busy = false;
    let lookupController;

    function updateSave() {
        const ready = rows.filter(canSaveBatchDomain).length;
        save.disabled = busy || !ready;
        save.textContent = ready ? `保存 ${ready} 个域名` : '保存可添加域名';
    }

    function renderRows() {
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const label of ['域名', ...fields.map(field => field[1]), '状态']) {
            const heading = document.createElement('th');
            heading.scope = 'col';
            heading.textContent = label;
            header.append(heading);
        }
        const body = table.createTBody();
        const editable = rows.filter(row => ['ready', 'manual', 'failed'].includes(row.status));

        for (const row of rows) {
            const tr = body.insertRow();
            tr.insertCell().textContent = row.domain;
            const editableRow = ['ready', 'manual', 'failed'].includes(row.status);
            for (const [key, label, type] of fields) {
                const cell = tr.insertCell();
                if (!editableRow) continue;
                const field = document.createElement('input');
                field.type = type;
                field.value = row[key] || '';
                field.setAttribute('aria-label', `${row.domain} ${label}`);
                field.addEventListener('input', () => {
                    row[key] = field.value.trim();
                    state.textContent = canSaveBatchDomain(row) ? '可保存' : '请补充或更正信息';
                    updateSave();
                });
                cell.append(field);
            }
            const state = tr.insertCell();
            state.textContent = { existing: '已存在，跳过', invalid: '域名格式无效', saved: '已保存',
                failed: '保存失败，可重试', ready: '可保存' }[row.status] || row.message || '请补充信息';
            if (['ready', 'manual'].includes(row.status)) {
                state.textContent = canSaveBatchDomain(row) ? '可保存' : row.message || '请补充或更正信息';
            }
        }
        results.replaceChildren(...(rows.length ? [table] : []));
        tools.hidden = !editable.length;
        get('batchRegistrars').replaceChildren(...[...new Set(editable.map(row => row.system).filter(Boolean))].map(name => {
            const option = document.createElement('option');
            option.value = name;
            return option;
        }));
        updateSave();
    }

    function setBusy(value) {
        busy = value;
        input.disabled = preview.disabled = value;
        close.disabled = value && !lookupController;
        close.textContent = lookupController ? '取消查询' : '关闭';
        results.inert = tools.inert = value;
        updateSave();
    }

    get('batchAddBtn').addEventListener('click', () => dialog.showModal());
    close.addEventListener('click', () => {
        if (lookupController) lookupController.abort();
        else dialog.close();
    });
    dialog.addEventListener('cancel', event => {
        if (!busy) return;
        event.preventDefault();
        lookupController?.abort();
    });
    input.addEventListener('input', () => {
        rows = [];
        status.textContent = '';
        renderRows();
    });
    preview.addEventListener('click', async () => {
        if (!input.value.trim()) {
            status.textContent = '请先粘贴域名清单。';
            return;
        }
        lookupController = new AbortController();
        setBusy(true);
        try {
            rows = await previewBatchDomains(input.value, (index, total) => {
                status.textContent = `已检查 ${index} / ${total}，正在查询…`;
            }, lookupController.signal);
            status.textContent = `已检查 ${rows.length} 个域名。请核对信息后保存。`;
            renderRows();
        } catch (error) {
            status.textContent = lookupController.signal.aborted ? '已取消查询。' : error.message || '查询失败，请重试。';
        } finally {
            lookupController = undefined;
            setBusy(false);
        }
    });
    get('batchApplyURL').addEventListener('click', () => {
        const name = get('batchRegistrar').value.trim().toLowerCase();
        const url = batchWebURL(get('batchRegistrarURL').value.trim());
        if (!name || !url) {
            status.textContent = '请填写注册商名称和有效的 HTTP 或 HTTPS 网址。';
            return;
        }
        const matches = rows.filter(row => ['ready', 'manual', 'failed'].includes(row.status)
            && row.system?.trim().toLowerCase() === name);
        for (const row of matches) row.systemURL = url;
        status.textContent = `已更新 ${matches.length} 个域名的续费入口。`;
        renderRows();
    });
    save.addEventListener('click', async () => {
        setBusy(true);
        try {
            await saveBatchDomains(rows, (index, total) => { status.textContent = `正在保存 ${index} / ${total}`; });
            const saved = rows.filter(row => row.status === 'saved').length;
            const failed = rows.filter(row => row.status === 'failed').length;
            status.textContent = `本清单已保存 ${saved} 个域名${failed ? `，${failed} 个保存失败，可重试` : ''}。`;
            renderRows();
            if (saved) await fetchDomains();
        } finally {
            setBusy(false);
        }
    });
}
