export const HTML_JS = `
// 00-config.js — 常量和全局变量

const DOMAINS_API = '/api/domains';
const CONFIG_API = '/api/config';
const ITEMS_PER_PAGE = 12; // 每页12个域名信息卡
let allDomains = []; // 存储所有域名数据
let currentFilteredDomains = []; // 存储当前过滤和搜索后的数据
let currentPage = 1; // 默认显示第一页
let currentGroup = '全部'; // 默认激活的分组
let currentSearchTerm = ''; // 搜索框默认为空
let currentStatusFilter = ''; // 概览信息卡默认为空
let globalConfig = { daysThreshold: 30 }; // 默认30天内为将到期
let lastOperatedDomain = null; // 存储最近操作的域名，用于临时置顶

// 01-utils.js — 工具函数

// 格式化日期为 YYYY-MM-DD
function formatDate(date) {
    const d = new Date(date);
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const year = d.getFullYear();
    return [year, month, day].join('-');
}

// 简单的域名格式验证
function isValidDomainFormat(domain) {
    const domainRegex = /^(?!-)(?!.*--)([a-zA-Z0-9-]{1,63}\\.)+[a-zA-Z]{2,}$/;
    return domainRegex.test(domain.toLowerCase());
}

// 判断是一级域名还是二级域名
function getDomainLevel(domain) {
    const parts = domain.split('.');
    if (parts.length <= 2) return '一级域名';
    return '二级域名';
}
function isPrimaryDomain(domain) {
    return getDomainLevel(domain) === '一级域名';
}

// 公开模式：用 ***** 隐藏域名前缀，只保留 TLD
function maskDomain(domain) {
    const parts = domain.split('.');
    if (parts.length < 2) return domain;
    // parts = ['sub', 'example', 'com'] → masked = ['*****', '*****'], tld = 'com'
    // parts = ['example', 'com'] → masked = ['*****'], tld = 'com'
    // parts = ['example', 'com', 'ua'] → masked = ['*****', '*****'], tld = 'ua'
    const tld = parts.pop();
    const masked = parts.map(() => '*****');
    return [...masked, tld].join('.');
}

// 公开模式：隐藏注册账号
function maskAccount(account) {
    if (!account) return '';
    return '***********';
}

// 自动计算域名到期日期
function calculateExpirationDate() {
    const registrationDateEl = document.getElementById('registrationDate');
    const renewalPeriodEl = document.getElementById('renewalPeriod');
    const renewalUnitEl = document.getElementById('renewalUnit');
    const expirationDateEl = document.getElementById('expirationDate');
    const regDateStr = registrationDateEl.value;
    const period = parseInt(renewalPeriodEl.value);
    const unit = renewalUnitEl.value;

    // 只有注册日期、续费周期数值和单位都有效时才计算
    if (regDateStr && period > 0 && unit) {
        const regDate = new Date(regDateStr);
        let calculatedExpirationDate = new Date(regDateStr);

        if (unit === 'year') {
            calculatedExpirationDate.setFullYear(regDate.getFullYear() + period);
        } else if (unit === 'month') {
            calculatedExpirationDate.setMonth(regDate.getMonth() + period);
        }
        // 格式化日期为 YYYY-MM-DD
        expirationDateEl.value = formatDate(calculatedExpirationDate);
    }
}

// 获取域名状态信息
function getDomainStatus(expirationDateStr) {
    if (!expirationDateStr) {
        return { statusText: '信息缺失', statusColor: '#95a5a6', daysRemaining: 'N/A' };
    }
    
    const now = new Date();
    const todayUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const expirationTime = Date.parse(expirationDateStr);
    if (isNaN(expirationTime)) {
        return { statusText: '日期格式错误', statusColor: '#95a5a6', daysRemaining: 'N/A' };
    }
    
    const timeDiff = expirationTime - todayUTC;
    const daysRemaining = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
    let statusText = '正常';
    let statusColor = '#2ecc71';

    if (daysRemaining <= 0) {
        statusText = '已到期';
        statusColor = '#e74c3c';
    } else if (daysRemaining <= globalConfig.daysThreshold) {
        statusText = '将到期';
        statusColor = '#f39c12';
    }

    return { statusText, statusColor, daysRemaining };
}

// 07-modal.js — 精美模态提示框（替代 browser alert/confirm）

// 全局唯一的提示框容器
let modalToast = null;

function ensureContainer() {
    if (modalToast) return;
    modalToast = document.createElement('div');
    modalToast.id = 'customToastContainer';
    modalToast.innerHTML = \`
    <div id="toastOverlay" class="toast-overlay" style="display:none;">
        <div class="toast-card">
            <div class="toast-icon" id="toastIcon"><i class="fas fa-info-circle"></i></div>
            <div class="toast-message" id="toastMessage"></div>
            <div class="toast-actions" id="toastActions">
                <button class="toast-btn toast-btn-primary" id="toastOkBtn">确定</button>
            </div>
        </div>
    </div>\`;
    document.body.appendChild(modalToast);
}

function getOverlay() {
    ensureContainer();
    return document.getElementById('toastOverlay');
}

function showModal(type, message) {
    return new Promise((resolve) => {
        const overlay = getOverlay();
        const icon = document.getElementById('toastIcon');
        const msg = document.getElementById('toastMessage');
        const actions = document.getElementById('toastActions');

        msg.textContent = message;
        actions.innerHTML = '';

        if (type === 'alert') {
            icon.innerHTML = '<i class="fas fa-info-circle" style="color:#186db3;"></i>';
            actions.innerHTML = '<button class="toast-btn toast-btn-primary" id="toastOkBtn">确定</button>';
            const btn = document.getElementById('toastOkBtn');
            btn.onclick = () => { overlay.style.display = 'none'; resolve(); };
        } else if (type === 'confirm') {
            icon.innerHTML = '<i class="fas fa-exclamation-triangle" style="color:#f39c12;"></i>';
            actions.innerHTML = \`
                <button class="toast-btn toast-btn-cancel" id="toastCancelBtn">取消</button>
                <button class="toast-btn toast-btn-primary" id="toastConfirmBtn">确定</button>\`;
            document.getElementById('toastCancelBtn').onclick = () => { overlay.style.display = 'none'; resolve(false); };
            document.getElementById('toastConfirmBtn').onclick = () => { overlay.style.display = 'none'; resolve(true); };
        } else if (type === 'error') {
            icon.innerHTML = '<i class="fas fa-times-circle" style="color:#e74c3c;"></i>';
            actions.innerHTML = '<button class="toast-btn toast-btn-primary" id="toastOkBtn">确定</button>';
            const btn = document.getElementById('toastOkBtn');
            btn.onclick = () => { overlay.style.display = 'none'; resolve(); };
        } else if (type === 'success') {
            icon.innerHTML = '<i class="fas fa-check-circle" style="color:#27ae60;"></i>';
            actions.innerHTML = '<button class="toast-btn toast-btn-primary" id="toastOkBtn">确定</button>';
            const btn = document.getElementById('toastOkBtn');
            btn.onclick = () => { overlay.style.display = 'none'; resolve(); };
        }

        overlay.style.display = 'flex';

        // 点击遮罩层不关闭（必须点按钮）
        overlay.onclick = (e) => {
            if (e.target === overlay) return;
        };
    });
}

// 公开 API
function showAlert(message) { return showModal('alert', message); }
function showConfirm(message) { return showModal('confirm', message); }
function showError(message) { return showModal('error', message); }
function showSuccess(message) { return showModal('success', message); }

// 02-api.js — 数据操作函数

// 异步获取全局配置
async function fetchConfig() {
    try {
        const response = await fetch(CONFIG_API);
        if (response.ok) {
            const config = await response.json();
            globalConfig = {
                ...globalConfig,
                ...config,
                daysThreshold: config.days || globalConfig.daysThreshold
            };
        }
    } catch (error) {
        console.error('获取配置信息失败:', error);
    }
}

// 导出数据: GET /api/domains
async function exportData() {
    try {
        const response = await fetch(DOMAINS_API);
        if (!response.ok) throw new Error('获取数据失败');

        const data = await response.json();
        const jsonString = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const date = new Date().toISOString().split('T')[0];
        a.download = \`domain_list_backup_\${date}.json\`;
        
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showSuccess('域名数据已成功导出为 JSON 文件！');
    } catch (error) {
        console.error('导出数据失败:', error);
        showError('导出数据失败: ' + error.message);
    }
}

// 导入数据: PUT /api/domains
function importData() {
    const fileInput = document.getElementById('importFileInput');
    if (!fileInput) return;
    fileInput.click();
    
    fileInput.onchange = async (event) => {
        const file = event.target.files[0];
        if (!file) return;
        if (!(await showConfirm(\`确定要导入文件 \${file.name} 吗？\\n警告: 这将替换所有现有域名数据!\`))) {
            fileInput.value = '';
            return;
        }

        try {
            const reader = new FileReader();
            reader.onload = async (e) => {
                try {
                    const jsonContent = e.target.result;
                    const domainsToImport = JSON.parse(jsonContent);
                    if (!Array.isArray(domainsToImport)) { throw new Error('JSON 文件格式错误，须为域名数组'); }

                    const response = await fetch(DOMAINS_API, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(domainsToImport),
                    });

                    if (!response.ok) {
                        const errorData = await response.json().catch(() => ({ error: '服务器错误' }));
                        throw new Error(errorData.error || response.statusText);
                    }
                    
                    const result = await response.json();
                    showSuccess(\`数据导入成功！共导入 \${result.count} 个域名\`);
                    await fetchDomains();
                } catch (jsonError) {
                    console.error('导入文件处理失败:', jsonError);
                    showError('导入文件处理失败: ' + jsonError.message);
                } finally {
                    fileInput.value = '';
                }
            };
            reader.readAsText(file);
        } catch (error) {
            console.error('读取文件失败:', error);
            showError('读取文件失败: ' + error.message);
            fileInput.value = '';
        }
    };
}

// 续费域名: PATCH /api/domains
async function renewDomain(domain, duration, unit) {
    try {
        const response = await fetch(DOMAINS_API, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ domain, duration, unit }),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({ error: '续费失败' }));
            throw new Error(errorData.error || response.statusText);
        }

        return await response.json();
    } catch (error) {
        console.error('续费失败:', error);
        throw error;
    }
}

// 批量删除选中的域名
async function batchDeleteDomains(domains) {
    if (!domains || domains.length === 0) {
        showAlert('请先勾选要删除的域名');
        return;
    }
    if (!(await showConfirm(\`确定要删除选中的 \${domains.length} 个域名吗？\`))) return;

    try {
        const response = await fetch(DOMAINS_API, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(domains),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({ error: '删除失败' }));
            throw new Error(errorData.error || response.statusText);
        }

        const result = await response.json();
        showSuccess(\`成功删除 \${result.deletedCount || domains.length} 个域名\`);
        currentPage = 1;
        await fetchDomains();
    } catch (error) {
        console.error('批量删除失败:', error);
        showError('批量删除失败: ' + error.message);
    }
}
// 域名排序逻辑
function sortDomains(domains) {
    return domains.sort((a, b) => {
        if (lastOperatedDomain) {
            if (a.domain === lastOperatedDomain) return -1;
            if (b.domain === lastOperatedDomain) return 1;
        }
        const statusA = getDomainStatus(a.expirationDate).statusText;
        const statusB = getDomainStatus(b.expirationDate).statusText;
        const getStatusPriority = (status) => {
            if (status === '已到期') return 1;
            if (status === '将到期') return 2;
            if (status === '正常') return 3;
            return 4;
        };
        const priorityA = getStatusPriority(statusA);
        const priorityB = getStatusPriority(statusB);
        if (priorityA !== priorityB) { return priorityA - priorityB; }
        if (priorityA === 3) {
            const isPrimaryA = isPrimaryDomain(a.domain);
            const isPrimaryB = isPrimaryDomain(b.domain);
            if (isPrimaryA && !isPrimaryB) return -1;
            if (!isPrimaryA && isPrimaryB) return 1;
        }
        const systemA = a.system || '';
        const systemB = b.system || '';
        return systemA.localeCompare(systemB);
    });
}

function resetFiltersAndRender() {
    lastOperatedDomain = null;
    currentStatusFilter = '';
    currentGroup = '全部';
    renderGroupTabs();
    applyFiltersAndSearch();
}

// 公开页面使用服务端注入的 INITIAL_DOMAINS（已脱敏），不调用 API
async function fetchDomains() {
    // 公开页面：使用服务端注入的脱敏数据
    if (typeof INITIAL_DOMAINS !== 'undefined' && INITIAL_DOMAINS !== null) {
        allDomains = sortDomains(INITIAL_DOMAINS.map(d => ({ ...d })));
        resetFiltersAndRender();
        return;
    }

    // 管理页面：通过 API 获取原始数据
    try {
        const response = await fetch(DOMAINS_API);
        if (!response.ok) throw new Error('获取域名失败');
        const data = await response.json();

        allDomains = sortDomains(data.map(d => ({ ...d })));
        resetFiltersAndRender();
    } catch (error) {
        console.error('获取域名失败:', error);
        if (IS_ADMIN) {
            showError('无法加载域名数据, 请检查API连接或登录状态');
        }
    }
}

// 提交 (添加/编辑) 域名
async function submitDomainForm(e) {
    e.preventDefault();
    const modal = document.getElementById('domainFormModal');
    const domainValue = document.getElementById('domain').value.trim();
    
    if (!isValidDomainFormat(domainValue)) {
        showAlert('请输入有效的域名格式，例如: example.com 或 sub.example.com');
        return;
    }
    
    const isPrimary = isPrimaryDomain(domainValue);
    let newDomainData = {
        originalDomain: document.getElementById('editOriginalDomain').value || domainValue,
        domain: domainValue,
        registrationDate: document.getElementById('registrationDate').value,
        expirationDate: document.getElementById('expirationDate').value,
        system: document.getElementById('system').value,
        systemURL: document.getElementById('systemURL').value,
        registerAccount: document.getElementById('registerAccount').value,
        groups: document.getElementById('groups').value,
        renewalPeriod: document.getElementById('renewalPeriod').value ? parseInt(document.getElementById('renewalPeriod').value) : null,
        renewalUnit: document.getElementById('renewalUnit').value || null,
    };
    
    if (isPrimary) {
        ['registrationDate', 'expirationDate', 'system', 'systemURL'].forEach(key => {
            if (!newDomainData[key]) { newDomainData[key] = ""; }
        });
    }

    try {
        const response = await fetch(DOMAINS_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newDomainData),
        });

        let responseData = {};
        try {
            responseData = await response.json();
        } catch (e) {
        }
        
        if (response.status === 409) { throw new Error('域名已存在，请勿重复添加'); }
        if (response.status === 422) { throw new Error(responseData.error || '信息不完整，请检查必填项'); }
        if (!response.ok) { throw new Error(responseData.error || response.statusText || '保存失败'); }
        
        modal.style.display = 'none';
        showSuccess(\`域名 \${newDomainData.domain} 保存成功！\`);
        lastOperatedDomain = newDomainData.domain;
        await fetchDomains();
    } catch (error) {
        console.error('保存域名失败:', error);
        showError('保存域名失败: ' + error.message);
    }
}

// 删除域名
async function deleteDomain(domain) {
    const domainsToDelete = [domain]; 

    try {
        const response = await fetch(DOMAINS_API, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(domainsToDelete), 
        });

        let responseData = {};
        try {
            responseData = await response.json();
        } catch (e) {
        }

        if (response.status === 404) {
             showAlert(\`域名 \${domain} 未找到或已被删除\`);
        } else if (!response.ok) {
            throw new Error(responseData.error || response.statusText || '删除失败');
        }
        
        const deletedCount = responseData.deletedCount || domainsToDelete.length;
        showSuccess(\`域名 \${domain} 已删除！\`);

        currentPage = 1;
        await fetchDomains();
    } catch (error) {
        console.error('删除域名失败:', error);
        showError('删除域名失败: ' + error.message);
    }
}

// 03-ui.js — 渲染函数

// 渲染域名信息概览
function renderSummary(domainsList) {
    const summaryEl = document.getElementById('summary');
    if (!summaryEl) return;

    const total = domainsList.length;
    let normalCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;

    domainsList.forEach(domain => {
        const { statusText } = getDomainStatus(domain.expirationDate);
        if (statusText === '正常') {
            normalCount++;
        } else if (statusText === '将到期') {
            expiringCount++;
        } else if (statusText === '已到期') {
            expiredCount++;
        }
    }); 

    const usableCount = normalCount + expiringCount;

    summaryEl.innerHTML = \`
        <div class="summary-card \${currentStatusFilter === '全部' ? 'active' : ''}" style="--color: #186db3;" data-filter="全部">
            <h3><i class="fa fa-list-ol"></i> 全部</h3>
            <p>\${total}</p>
        </div>
        <div class="summary-card \${currentStatusFilter === '正常' ? 'active' : ''}" style="--color: #1dab58;" data-filter="正常">
            <h3><i class="fa fa-check"></i> 正常</h3>
            <p>\${usableCount}</p>
        </div>
        <div class="summary-card \${currentStatusFilter === '将到期' ? 'active' : ''}" style="--color: #f39c12;" data-filter="将到期">
            <h3><i class="fa fa-exclamation-triangle"></i> 将到期</h3>
            <p>\${expiringCount}</p>
        </div>
        <div class="summary-card \${currentStatusFilter === '已到期' ? 'active' : ''}" style="--color: #e74c3c;" data-filter="已到期">
            <h3><i class="fa fa-times"></i> 已到期</h3>
            <p>\${expiredCount}</p>
        </div>
    \`;

    summaryEl.querySelectorAll('.summary-card').forEach(card => {
        card.addEventListener('click', handleSummaryClick);
    });
}

// 渲染分组标签
function renderGroupTags(groupsStr) {
    if (!groupsStr) return '<span class="group-tag tag-ungrouped">未分组</span>';
    const tags = groupsStr.split(',').map(g => g.trim()).filter(g => g).map(g =>
        \`<span class="group-tag">\${g}</span>\`
    ).join('');
    return \`<span class="group-tags-container">\${tags}</span>\`;
}

// 渲染分组标签
function renderGroupTabs() {
    const tabsEl = document.getElementById('groupTabs');
    const existingGroups = ['全部', '一级域名', '二级域名', '未分组'];
    const customGroups = new Set();
    
    allDomains.forEach(d => {
        const groups = (d.groups || '').split(',').map(g => g.trim()).filter(g => g);
        groups.forEach(g => customGroups.add(g));
    });

    let html = '';
    existingGroups.forEach(g => {
        html += \`<button class="tab-btn \${currentGroup === g ? 'active' : ''}" data-group="\${g}">\${g}</button>\`;
    });

    customGroups.forEach(g => {
        if (!existingGroups.includes(g)) {
             html += \`<button class="tab-btn \${currentGroup === g ? 'active' : ''}" data-group="\${g}">\${g}</button>\`;
        }
    });

    tabsEl.innerHTML = html;
}

// 生成单个域名卡片的 HTML
function createDomainCard(info) {
    const { statusText, statusColor, daysRemaining } = getDomainStatus(info.expirationDate);
    const registrationDate = new Date(info.registrationDate);
    const expirationDate = new Date(info.expirationDate);
    const today = new Date();
    
    let progressPercentage = 0;
    let totalDays = 0;
    let daysElapsed = 0;
    let remainingText = daysRemaining;
    let elapsedText = 'N/A';
    let progressPercentText = 'N/A';

    if (info.registrationDate && info.expirationDate) {
         totalDays = (expirationDate - registrationDate) / (1000 * 60 * 60 * 24);
         daysElapsed = (today - registrationDate) / (1000 * 60 * 60 * 24);
         progressPercentage = Math.min(100, Math.max(0, (daysElapsed / totalDays) * 100));
         progressPercentText = progressPercentage.toFixed(1) + '%';
         const elapsedDays = Math.floor(daysElapsed);
         elapsedText = elapsedDays > 0 ? elapsedDays + ' 天' : '0 天';
         remainingText = daysRemaining > 0 ? daysRemaining + ' 天' : '已到期';
         if (daysRemaining <= 0) { elapsedText = Math.floor(totalDays) + ' 天'; }
    } else {
        progressPercentage = 0;
        remainingText = 'N/A';
        elapsedText = 'N/A';
        progressPercentText = 'N/A';
    }

    // 根据模式构建卡片
    const displayDomain = IS_ADMIN ? info.domain : maskDomain(info.domain);
    const displayAccount = IS_ADMIN ? (info.registerAccount || 'N/A') : (info.registerAccount ? maskAccount(info.registerAccount) : 'N/A');
    const domainClass = IS_ADMIN ? 'card-domain' : 'card-domain-masked';
    const checkboxHTML = IS_ADMIN ? \`<input type="checkbox" class="card-checkbox" data-domain="\${info.domain}">\` : '';
    const actionsHTML = IS_ADMIN ? \`
        <div class="card-actions">
            \${checkboxHTML}
            <div class="card-action-icons">
                <i class="fas fa-copy card-action-icon copy-icon" data-domain="\${info.domain}" title="克隆此卡片"></i>
                <i class="fas fa-sync-alt card-action-icon renew-icon" data-domain="\${info.domain}" title="续期"></i>
                <i class="fas fa-edit card-action-icon edit-icon" data-domain="\${info.domain}" title="编辑"></i>
                <i class="fas fa-trash-alt card-action-icon delete-icon" data-domain="\${info.domain}" title="删除"></i>
            </div>
        </div>\` : '';

    return \`
        <div class="domain-card" style="--status-color: \${statusColor}; --border-color: \${statusColor};">
            <div class="card-header">
                <span class="\${domainClass}" data-domain="\${IS_ADMIN ? info.domain : ''}">\${displayDomain}</span>
                <span class="card-status">\${statusText}</span>
            </div>
            <div class="card-info">
                <p><strong><i class="fa fa-registered"></i> 注册商: </strong> <a href="\${info.systemURL}" target="_blank" title="点击直达">\${info.system || 'N/A'}</a></p>
                <p><strong><i class="fa fa-user"></i> 注册账号: </strong> \${displayAccount}</p>
                <p><strong><i class="fa fa-calendar"></i> 注册时间: </strong> \${info.registrationDate || 'N/A'}</p>
                <p><strong><i class="fa fa-calendar"></i> 到期时间: </strong> \${info.expirationDate || 'N/A'}</p>
                <p>\${renderGroupTags(info.groups)}</p>
            </div>
            <div class="card-footer">
                <div class="progress-bar-container">
                    <div class="progress-bar" style="width: \${progressPercentage}%;"></div>
                    <span class="progress-percent-display">\${progressPercentText}</span>
                </div>
                <div class="progress-text">已使用 \${elapsedText} | 剩余 \${remainingText}</div>
                \${actionsHTML}
            </div>
        </div>
    \`;
}

// 渲染当前页的域名卡片
function renderDomainCards() {
    const listEl = document.getElementById('domainList');
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const end = start + ITEMS_PER_PAGE;
    const domainsToRender = currentFilteredDomains.slice(start, end);

    if (domainsToRender.length === 0) {
        listEl.innerHTML = '<p style="text-align: center; font-size: 1rem; color: #555;">没有符合条件的域名记录</p>';
    } else {
        listEl.innerHTML = domainsToRender.map(createDomainCard).join('');
    }

    // 仅管理模式下绑定卡片交互事件
    if (IS_ADMIN) {
        // 复制事件（点击域名复制）
        listEl.querySelectorAll('.card-domain').forEach(el => {
            el.addEventListener('click', (e) => {
                navigator.clipboard.writeText(e.target.dataset.domain);
                showAlert(\`已复制域名: \${e.target.dataset.domain}\`);
            });
        });
        
        // 编辑事件
        listEl.querySelectorAll('.edit-icon').forEach(el => {
            el.addEventListener('click', (e) => {
                const domain = e.target.dataset.domain;
                const domainInfo = allDomains.find(d => d.domain === domain);
                if (domainInfo) openDomainForm(domainInfo);
            });
        });
        
        // 续期事件
        listEl.querySelectorAll('.renew-icon').forEach(el => {
            el.addEventListener('click', (e) => {
                const domain = e.target.dataset.domain;
                const domainInfo = allDomains.find(d => d.domain === domain);
                if (domainInfo) openRenewModal(domainInfo);
            });
        });
        
        // 复制新建事件（用该卡片信息预填充表单）
        listEl.querySelectorAll('.copy-icon').forEach(el => {
            el.addEventListener('click', (e) => {
                const domain = e.target.dataset.domain;
                const domainInfo = allDomains.find(d => d.domain === domain);
                if (domainInfo) openDomainFormWithCopy(domainInfo);
            });
        });
        
        // 删除事件
        listEl.querySelectorAll('.delete-icon').forEach(el => {
            el.addEventListener('click', async (e) => {
                const domain = e.target.dataset.domain;
                if (await showConfirm(\`确定要删除域名 \${domain} 吗？\`)) {
                    await deleteDomain(domain);
                }
            });
        });
    }
    
    renderPagination();
}

// 渲染分页控件
function renderPagination() {
    const paginationEl = document.getElementById('pagination');
    const totalPages = Math.ceil(currentFilteredDomains.length / ITEMS_PER_PAGE);
    if (totalPages <= 1) { paginationEl.innerHTML = ''; return; }

    let html = '';
    html += \`<button class="page-btn" \${currentPage === 1 ? 'disabled' : ''} data-page="\${currentPage - 1}"><i class="fas fa-arrow-left"></i></button>\`;
    let startPage = Math.max(1, currentPage - 2);
    let endPage = Math.min(totalPages, currentPage + 2);
    if (startPage > 1) {
        html += \`<button class="page-btn" data-page="1">1</button>\`;
        if (startPage > 2) html += \`<span class="page-dots">...</span>\`;
    }
    for (let i = startPage; i <= endPage; i++) {
        html += \`<button class="page-btn \${currentPage === i ? 'active' : ''}" data-page="\${i}">\${i}</button>\`;
    }
    if (endPage < totalPages) {
        if (endPage < totalPages - 1) html += \`<span class="page-dots">...</span>\`;
        html += \`<button class="page-btn" data-page="\${totalPages}">\${totalPages}</button>\`;
    }
    html += \`<button class="page-btn" \${currentPage === totalPages ? 'disabled' : ''} data-page="\${currentPage + 1}"><i class="fas fa-arrow-right"></i></button>\`;

    paginationEl.innerHTML = html;
    paginationEl.querySelectorAll('.page-btn').forEach(button => {
        button.addEventListener('click', (e) => {
            const target = e.target.closest('.page-btn');
            if (!target) return;
            const page = parseInt(target.dataset.page);
            if (page && page >= 1 && page <= totalPages) {
                currentPage = page;
                renderDomainCards();
            }
        });
    });
}

// 04-form.js — 表单逻辑

// 打开添加/编辑表单
function openDomainForm(domainInfo = null) {
    const modal = document.getElementById('domainFormModal');
    if (!modal) return;
    const form = document.getElementById('domainForm');
    const title = modal.querySelector('h2');
    const warningEl = document.getElementById('domainFillWarning');
    const renewalPeriodEl = document.getElementById('renewalPeriod');
    const renewalUnitEl = document.getElementById('renewalUnit');
    const expirationDateEl = document.getElementById('expirationDate');
    form.reset();

    if (warningEl) { warningEl.style.display = 'none'; }
    
    if (domainInfo) {
        title.textContent = '编辑域名';
        document.getElementById('editOriginalDomain').value = domainInfo.domain;
        document.getElementById('domain').value = domainInfo.domain;
        document.getElementById('registrationDate').value = domainInfo.registrationDate || '';
        document.getElementById('expirationDate').value = domainInfo.expirationDate || '';
        document.getElementById('system').value = domainInfo.system || '';
        document.getElementById('systemURL').value = domainInfo.systemURL || '';
        document.getElementById('registerAccount').value = domainInfo.registerAccount || '';
        initGroupsTags(domainInfo.groups || '');
        renewalPeriodEl.value = domainInfo.renewalPeriod || '';
        renewalUnitEl.value = domainInfo.renewalUnit || 'year';
        document.getElementById('domain').disabled = false;
    } else {
        title.textContent = '添加域名';
        document.getElementById('editOriginalDomain').value = '';
        document.getElementById('domain').disabled = false;
        renewalPeriodEl.value = '';
        renewalUnitEl.value = 'year';
        expirationDateEl.value = '';
        initGroupsTags('');
    }
    
    updateFormRequiredStatus(document.getElementById('domain').value);
    modal.style.display = 'block';
}

// 以某个域名卡片的信息预填充添加表单（用于克隆新建）
function openDomainFormWithCopy(domainInfo) {
    const modal = document.getElementById('domainFormModal');
    if (!modal) return;
    const form = document.getElementById('domainForm');
    const title = modal.querySelector('h2');
    const warningEl = document.getElementById('domainFillWarning');
    form.reset();

    if (warningEl) { warningEl.style.display = 'none'; }

    // 克隆信息，但域名留空（新建模式）
    title.textContent = '克隆域名';
    document.getElementById('editOriginalDomain').value = '';
    document.getElementById('domain').value = '';
    document.getElementById('domain').disabled = false;
    document.getElementById('registrationDate').value = domainInfo.registrationDate || '';
    document.getElementById('expirationDate').value = domainInfo.expirationDate || '';
    document.getElementById('system').value = domainInfo.system || '';
    document.getElementById('systemURL').value = domainInfo.systemURL || '';
    document.getElementById('registerAccount').value = domainInfo.registerAccount || '';
    initGroupsTags(domainInfo.groups || '');

    // 续费周期信息
    const renewalPeriodEl = document.getElementById('renewalPeriod');
    const renewalUnitEl = document.getElementById('renewalUnit');
    renewalPeriodEl.value = domainInfo.renewalPeriod || '';
    renewalUnitEl.value = domainInfo.renewalUnit || 'year';

    // 聚焦到域名输入框
    document.getElementById('domain').focus();
    updateFormRequiredStatus(''); // 空域名状态下更新提示
    modal.style.display = 'block';
}

// 动态切换表单必填项的提示
function updateFormRequiredStatus(domainValue) {
    const domainValueTrimmed = domainValue.trim();
    const isPrimary = isPrimaryDomain(domainValueTrimmed);
    const requiredFields = ['registrationDate', 'expirationDate', 'system', 'systemURL'];
    const warningEl = document.getElementById('domainFillWarning');
    const originalDomain = document.getElementById('editOriginalDomain').value;
    const domainExists = allDomains.some(d => d.domain === domainValueTrimmed && d.domain !== originalDomain);

    if (!domainValueTrimmed) {
        if (warningEl) { warningEl.style.display = 'none'; }
        requiredFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.required = true; el.placeholder = '二级域名必填'; }
        });
        return;
    }
    
    if (domainExists) {
        if (warningEl) {
            warningEl.textContent = '域名已存在，请勿重复添加';
            warningEl.style.color = '#e74c3c'; 
            warningEl.style.display = 'block';
        }
        requiredFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.required = false; el.placeholder = '已存在，无需填写'; }
        });
        return; 
    }

    if (warningEl) { warningEl.style.display = 'block'; }
    if (isPrimary) {
        if (warningEl) {
            warningEl.textContent = '检测为一级域名，可不填写日期和注册商，将使用 WHOIS API 自动获取';
            warningEl.style.color = '#f39c12';
        }
        requiredFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.required = false; el.placeholder = '一级域名可留空'; }
        });
    } else {
        if (warningEl) {
            warningEl.textContent = '检测为二级域名，日期和注册商为必填项, 无法使用 WHOIS API 自动获取';
            warningEl.style.color = '#e74c3c';
        }
        requiredFields.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.required = true; el.placeholder = '二级域名必填'; }
        });
    }
}

// ===== 分组标签管理 =====

// 获取所有已有分组（去重）
function getAllExistingGroups() {
    const groups = new Set();
    allDomains.forEach(d => {
        (d.groups || '').split(',').map(g => g.trim()).filter(g => g).forEach(g => groups.add(g));
    });
    return Array.from(groups).sort();
}

// 获取当前已选标签
function getCurrentGroupTags() {
    return Array.from(document.querySelectorAll('#groupsTagList .group-tag')).map(t => t.dataset.group);
}

// 更新隐藏 input
function updateGroupsHiddenInput() {
    const tags = getCurrentGroupTags();
    document.getElementById('groups').value = tags.join(', ');
}

// 添加一个分组标签
function addGroupTag(name) {
    name = name.trim();
    if (!name) return;
    const current = getCurrentGroupTags();
    if (current.includes(name)) return;

    const tagList = document.getElementById('groupsTagList');
    const tag = document.createElement('span');
    tag.className = 'group-tag';
    tag.dataset.group = name;
    tag.innerHTML = \`\${name}<span class="group-tag-remove" data-group="\${name}">&times;</span>\`;
    tagList.appendChild(tag);

    tag.querySelector('.group-tag-remove').addEventListener('click', () => removeGroupTag(name));
    tagList.classList.add('has-tags');
    updateGroupsHiddenInput();
}

// 删除一个分组标签
function removeGroupTag(name) {
    const tag = document.querySelector(\`#groupsTagList .group-tag[data-group="\${name}"]\`);
    if (tag) tag.remove();
    const tagList = document.getElementById('groupsTagList');
    if (!tagList.querySelector('.group-tag')) tagList.classList.remove('has-tags');
    updateGroupsHiddenInput();
}

// 初始化分组标签
function initGroupsTags(groupsStr) {
    const tagList = document.getElementById('groupsTagList');
    tagList.innerHTML = '';
    tagList.classList.remove('has-tags');
    if (groupsStr) {
        groupsStr.split(',').map(g => g.trim()).filter(g => g).forEach(g => addGroupTag(g));
    }
    updateGroupsHiddenInput();
}

// 显示分组下拉列表
function showGroupsDropdown(filter) {
    const dropdown = document.getElementById('groupsDropdown');
    const allGroups = getAllExistingGroups();
    const currentTags = getCurrentGroupTags();
    const filtered = filter
        ? allGroups.filter(g => g.includes(filter) && !currentTags.includes(g))
        : allGroups.filter(g => !currentTags.includes(g));

    if (filtered.length === 0) {
        dropdown.style.display = 'none';
        return;
    }

    dropdown.innerHTML = filtered.map(g =>
        \`<div class="autocomplete-dropdown-item" data-group="\${g}">\${g}</div>\`
    ).join('');
    dropdown.style.display = 'block';
}

// 隐藏分组下拉列表
function hideGroupsDropdown() {
    document.getElementById('groupsDropdown').style.display = 'none';
}

// ===== 注册商下拉 =====

// 获取所有已有注册商名称
function getAllExistingSystems() {
    const systems = new Set();
    allDomains.forEach(d => {
        if (d.system) systems.add(d.system);
    });
    return Array.from(systems).sort();
}

// 获取所有已有注册商地址
function getAllExistingSystemURLs() {
    const urls = new Set();
    allDomains.forEach(d => {
        if (d.systemURL) urls.add(d.systemURL);
    });
    return Array.from(urls).sort();
}

// 获取所有已有注册账号
function getAllExistingRegisterAccounts() {
    const accounts = new Set();
    allDomains.forEach(d => {
        if (d.registerAccount) accounts.add(d.registerAccount);
    });
    return Array.from(accounts).sort();
}

// 显示注册商下拉
function showAutocompleteDropdown(inputId, dropdownId, dataFn) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    const allItems = dataFn();
    const filter = input.value.toLowerCase();
    const filtered = filter
        ? allItems.filter(item => item.toLowerCase().includes(filter))
        : allItems;

    if (filtered.length === 0) {
        dropdown.style.display = 'none';
        return;
    }

    dropdown.innerHTML = filtered.map(item =>
        \`<div class="autocomplete-dropdown-item" data-value="\${item}">\${item}</div>\`
    ).join('');
    dropdown.style.display = 'block';
}

// 隐藏注册商下拉
function hideAutocompleteDropdown(dropdownId) {
    document.getElementById(dropdownId).style.display = 'none';
}

// 08-renewal.js — 续费模态框逻辑

// 打开续费模态框
function openRenewModal(domainInfo) {
    const overlay = document.getElementById('renewOverlay');
    if (!overlay) return;

    // 设置域名显示
    document.getElementById('renewDomainName').textContent = domainInfo.domain;

    // 默认值：续费1年
    document.getElementById('renewDuration').value = 1;
    document.getElementById('renewUnitSelect').value = 'year';

    // 存储当前操作的域名数据
    overlay.dataset.domain = domainInfo.domain;

    overlay.style.display = 'flex';
}

// 关闭续费模态框
function closeRenewModal() {
    const overlay = document.getElementById('renewOverlay');
    if (overlay) overlay.style.display = 'none';
}

// 提交续费
async function submitRenew() {
    const overlay = document.getElementById('renewOverlay');
    const domain = overlay.dataset.domain;
    const duration = parseInt(document.getElementById('renewDuration').value);
    const unit = document.getElementById('renewUnitSelect').value;

    if (!domain) return;

    if (!duration || duration < 1) {
        showAlert('请输入有效的续费时长');
        return;
    }

    try {
        const result = await renewDomain(domain, duration, unit);
        closeRenewModal();

        const unitLabel = unit === 'year' ? '年' : '月';
        showSuccess(\`\${domain} 已续费\${duration}\${unitLabel}\\n到期时间：\${result.newExpirationDate}\`);

        lastOperatedDomain = domain;
        await fetchDomains();
    } catch (error) {
        showError('续费失败: ' + error.message);
    }
}

// 09-batch-add.js — 管理页批量添加
function batchDate(value) {
    const date = String(value || '').match(/^\\d{4}-\\d{2}-\\d{2}(?=$|T)/)?.[0];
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
    const names = [...new Set(input.split(/\\r?\\n/).map(value => value.trim().toLowerCase()).filter(Boolean))];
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
                const lookup = await fetch(\`/api/whois/\${encodeURIComponent(domain)}\`, { signal: requestSignal() });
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
            const response = await fetch(\`\${DOMAINS_API}?createOnly=1\`, {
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
        save.textContent = ready ? \`保存 \${ready} 个域名\` : '保存可添加域名';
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
                field.setAttribute('aria-label', \`\${row.domain} \${label}\`);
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
                status.textContent = \`已检查 \${index} / \${total}，正在查询…\`;
            }, lookupController.signal);
            status.textContent = \`已检查 \${rows.length} 个域名。请核对信息后保存。\`;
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
        status.textContent = \`已更新 \${matches.length} 个域名的续费入口。\`;
        renderRows();
    });
    save.addEventListener('click', async () => {
        setBusy(true);
        try {
            await saveBatchDomains(rows, (index, total) => { status.textContent = \`正在保存 \${index} / \${total}\`; });
            const saved = rows.filter(row => row.status === 'saved').length;
            const failed = rows.filter(row => row.status === 'failed').length;
            status.textContent = \`本清单已保存 \${saved} 个域名\${failed ? \`，\${failed} 个保存失败，可重试\` : ''}。\`;
            renderRows();
            if (saved) await fetchDomains();
        } finally {
            setBusy(false);
        }
    });
}

// 05-filters.js — 分组、搜索过滤、状态筛选

function applyFiltersAndSearch() {
    const commonFilters = (domain) => {
        // 分组过滤
        const domainGroups = (domain.groups || '').split(',').map(g => g.trim()).filter(g => g);
        const domainLevel = getDomainLevel(domain.domain);
        let groupMatch = true;

        if (currentGroup === '一级域名') {
            groupMatch = domainLevel === '一级域名';
        } else if (currentGroup === '二级域名') {
            groupMatch = domainLevel === '二级域名';
        } else if (currentGroup === '未分组') {
            groupMatch = domainGroups.length === 0;
        } else if (currentGroup !== '全部') {
            groupMatch = domainGroups.includes(currentGroup);
        }
        if (!groupMatch) return false;

        // 搜索过滤
        const searchTerm = currentSearchTerm.toLowerCase();
        if (searchTerm) {
            return (
                domain.domain.toLowerCase().includes(searchTerm) || // 域名
                (domain.system || '').toLowerCase().includes(searchTerm) || // 注册商
                (domain.registerAccount || '').toLowerCase().includes(searchTerm) || // 注册账号
                (domain.groups || '').toLowerCase().includes(searchTerm) // 分组
            );
        }
        return true;
    };
    
    // 计算 domainsForSummary
    const domainsForSummary = allDomains.filter(commonFilters);
    renderSummary(domainsForSummary);

    // 计算 currentFilteredDomains
    currentFilteredDomains = domainsForSummary.filter(domain => {
        const { statusText } = getDomainStatus(domain.expirationDate);
        if (currentStatusFilter === '' || currentStatusFilter === '全部') { return true; }
        if (currentStatusFilter === '正常') {
            return (statusText === '正常' || statusText === '将到期');
        } else {
            return (statusText === currentStatusFilter);
        }
    });

    renderDomainCards();
}

// 处理概览卡片点击事件
function handleSummaryClick(e) {
    const clickedCard = e.currentTarget;
    const filterValue = clickedCard.dataset.filter;

    // 移除所有卡片的 active 状态
    document.querySelectorAll('#summary .summary-card').forEach(card => {
        card.classList.remove('active');
    });

    clickedCard.classList.add('active'); // 为当前点击的卡片添加 active 状态
    currentStatusFilter = filterValue; // 更新状态筛选变量
    currentGroup = '全部'; // 将分组筛选重置为"全部"

    // 移除分组标签的 active 状态
    document.querySelectorAll('#groupTabs .tab-btn').forEach(tab => {
        tab.classList.remove('active');
    });
    // 重新激活 "全部" 标签
    const allTab = document.querySelector('#groupTabs .tab-btn[data-group="全部"]');
    if (allTab) { allTab.classList.add('active'); }

    currentPage = 1; // 重置页码并应用新的筛选
    applyFiltersAndSearch();
}

// 处理分组标签点击事件
function handleTabClick(e) {
    const clickedTab = e.target;
    if (!clickedTab.classList.contains('tab-btn')) {
        return;
    }

    // 移除所有标签的 active 类
    const allTabs = document.querySelectorAll('#groupTabs .tab-btn');
    allTabs.forEach(tab => {
        tab.classList.remove('active');
    });

    // 为当前点击的标签添加 active 类
    clickedTab.classList.add('active');

    // 清除概览卡片的筛选状态
    currentStatusFilter = '';
    const allSummaryCards = document.querySelectorAll('#summary .summary-card');
    allSummaryCards.forEach(card => {
        card.classList.remove('active');
    });

    // 更新全局变量并应用筛选
    currentGroup = clickedTab.dataset.group;
    currentPage = 1; // 切换分组后回到第一页
    applyFiltersAndSearch();
}

// 06-init.js — 事件监听和初始化

window.addEventListener('load', async () => {
    await fetchConfig();
    await fetchDomains();

    if (IS_ADMIN) {
        // 管理模式：绑定管理按钮事件
        document.getElementById('addDomainBtn').addEventListener('click', () => openDomainForm());
        initBatchAdd();
        document.getElementById('exportDataBtn').addEventListener('click', exportData);
        document.getElementById('importDataBtn').addEventListener('click', importData);

        // 全选按钮：勾选/取消当前页面所有可见卡片
        document.getElementById('selectAllBtn').addEventListener('click', () => {
            const checkboxes = document.querySelectorAll('#domainList .card-checkbox');
            const allChecked = Array.from(checkboxes).every(cb => cb.checked);
            checkboxes.forEach(cb => cb.checked = !allChecked);
        });

        // 批量删除按钮
        document.getElementById('batchDeleteBtn').addEventListener('click', () => {
            const checked = document.querySelectorAll('#domainList .card-checkbox:checked');
            const domains = Array.from(checked).map(cb => cb.dataset.domain);
            batchDeleteDomains(domains);
        });

        // 退出登录按钮
        document.getElementById('logoutBtn').addEventListener('click', () => {
            window.location.href = '/logout';
        });

        // 模态框事件
        const modal = document.getElementById('domainFormModal');
        if (modal) {
            modal.querySelector('.close-btn').addEventListener('click', () => modal.style.display = 'none');
            window.addEventListener('click', (event) => {
                if (event.target === modal) { modal.style.display = 'none'; }
            });
            document.getElementById('domainForm').addEventListener('submit', submitDomainForm);
        }

        // 续费弹窗事件
        const renewOverlay = document.getElementById('renewOverlay');
        if (renewOverlay) {
            document.getElementById('renewCancelBtn').addEventListener('click', closeRenewModal);
            document.getElementById('renewConfirmBtn').addEventListener('click', submitRenew);
            renewOverlay.addEventListener('click', (event) => {
                if (event.target === renewOverlay) closeRenewModal();
            });
        }

        // 分组标签输入事件
        const groupsInput = document.getElementById('groupsInput');
        if (groupsInput) {
            groupsInput.addEventListener('focus', () => {
                showGroupsDropdown(groupsInput.value);
            });
            groupsInput.addEventListener('input', (e) => {
                showGroupsDropdown(e.target.value);
            });
            groupsInput.addEventListener('keydown', (e) => {
                if (e.key === ' ' || e.key === ',') {
                    e.preventDefault();
                    const val = e.target.value.replace(/,/g, '').trim();
                    if (val) {
                        addGroupTag(val);
                        e.target.value = '';
                        hideGroupsDropdown();
                    }
                }
                if (e.key === 'Enter') {
                    const val = e.target.value.trim();
                    if (val) {
                        e.preventDefault();
                        addGroupTag(val);
                        e.target.value = '';
                        hideGroupsDropdown();
                    }
                }
                if (e.key === 'Backspace' && !e.target.value) {
                    const tags = getCurrentGroupTags();
                    if (tags.length > 0) removeGroupTag(tags[tags.length - 1]);
                }
            });
            groupsInput.addEventListener('blur', () => {
                setTimeout(hideGroupsDropdown, 200);
            });
            // 点击下拉选项
            document.getElementById('groupsDropdown').addEventListener('click', (e) => {
                const item = e.target.closest('.autocomplete-dropdown-item');
                if (item) {
                    addGroupTag(item.dataset.group);
                    groupsInput.value = '';
                    hideGroupsDropdown();
                    groupsInput.focus();
                }
            });
        }

        // 注册商名称下拉事件
        const systemInput = document.getElementById('system');
        if (systemInput) {
            systemInput.addEventListener('focus', () => showAutocompleteDropdown('system', 'systemDropdown', getAllExistingSystems));
            systemInput.addEventListener('input', () => showAutocompleteDropdown('system', 'systemDropdown', getAllExistingSystems));
            systemInput.addEventListener('blur', () => setTimeout(() => hideAutocompleteDropdown('systemDropdown'), 200));
            document.getElementById('systemDropdown').addEventListener('click', (e) => {
                const item = e.target.closest('.autocomplete-dropdown-item');
                if (item) {
                    systemInput.value = item.dataset.value;
                    hideAutocompleteDropdown('systemDropdown');
                    systemInput.focus();
                }
            });
        }

        // 注册商地址下拉事件
        const systemURLInput = document.getElementById('systemURL');
        if (systemURLInput) {
            systemURLInput.addEventListener('focus', () => showAutocompleteDropdown('systemURL', 'systemURLDropdown', getAllExistingSystemURLs));
            systemURLInput.addEventListener('input', () => showAutocompleteDropdown('systemURL', 'systemURLDropdown', getAllExistingSystemURLs));
            systemURLInput.addEventListener('blur', () => setTimeout(() => hideAutocompleteDropdown('systemURLDropdown'), 200));
            document.getElementById('systemURLDropdown').addEventListener('click', (e) => {
                const item = e.target.closest('.autocomplete-dropdown-item');
                if (item) {
                    systemURLInput.value = item.dataset.value;
                    hideAutocompleteDropdown('systemURLDropdown');
                    systemURLInput.focus();
                }
            });
        }

        // 注册账号下拉事件
        const registerAccountInput = document.getElementById('registerAccount');
        if (registerAccountInput) {
            registerAccountInput.addEventListener('focus', () => showAutocompleteDropdown('registerAccount', 'registerAccountDropdown', getAllExistingRegisterAccounts));
            registerAccountInput.addEventListener('input', () => showAutocompleteDropdown('registerAccount', 'registerAccountDropdown', getAllExistingRegisterAccounts));
            registerAccountInput.addEventListener('blur', () => setTimeout(() => hideAutocompleteDropdown('registerAccountDropdown'), 200));
            document.getElementById('registerAccountDropdown').addEventListener('click', (e) => {
                const item = e.target.closest('.autocomplete-dropdown-item');
                if (item) {
                    registerAccountInput.value = item.dataset.value;
                    hideAutocompleteDropdown('registerAccountDropdown');
                    registerAccountInput.focus();
                }
            });
        }

        // 绑定注册日期和续费周期变动事件
        const registrationDateEl = document.getElementById('registrationDate');
        const renewalPeriodEl = document.getElementById('renewalPeriod');
        const renewalUnitEl = document.getElementById('renewalUnit');
        const domainEl = document.getElementById('domain');
        const calculationElements = [registrationDateEl, renewalPeriodEl, renewalUnitEl];
        calculationElements.forEach(el => {
            if (el) {
                el.addEventListener('change', calculateExpirationDate);
                el.addEventListener('input', calculateExpirationDate);
            }
        });

        // 监听域名输入，动态切换必填状态
        if (domainEl) {
            domainEl.addEventListener('input', (e) => {
                updateFormRequiredStatus(e.target.value);
            });
        }
    } else {
        // 公开模式：登录按钮跳转 /admin
        document.getElementById('loginBtn').addEventListener('click', () => {
            window.location.href = '/admin';
        });
    }

    // 公共事件：搜索框（两种模式都有）
    const searchBox = document.getElementById('searchBox');
    if (searchBox) {
        let searchTimeout;
        searchBox.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                currentSearchTerm = e.target.value.trim();
                currentPage = 1;
                applyFiltersAndSearch();
            }, 300);
        });
    }

    // 公共事件：分组标签（两种模式都有）
    const groupTabs = document.getElementById('groupTabs');
    if (groupTabs) {
        groupTabs.addEventListener('click', handleTabClick);
    }
});

`;
