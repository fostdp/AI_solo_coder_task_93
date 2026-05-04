const API_BASE = '/api';

let currentPage = 1;
const pageSize = 10;
let currentFilter = '';
let currentSearch = '';
let currentCustomerId = null;
let currentTagFilter = '';
let allTags = [];
let dailyChart = null;
let insuranceChart = null;
let intentChart = null;
let recognition = null;
let isListening = false;

let notificationEnabled = false;
let notificationCheckInterval = null;

const elements = {
    searchInput: document.getElementById('searchInput'),
    searchBtn: document.getElementById('searchBtn'),
    filterSelect: document.getElementById('filterSelect'),
    tagFilterSelect: document.getElementById('tagFilterSelect'),
    addCustomerBtn: document.getElementById('addCustomerBtn'),
    customerList: document.getElementById('customerList'),
    pagination: document.getElementById('pagination'),
    statsBar: document.getElementById('statsBar'),
    totalCustomers: document.getElementById('totalCustomers'),
    todayFollow: document.getElementById('todayFollow'),
    weekFollow: document.getElementById('weekFollow'),
    customerModal: document.getElementById('customerModal'),
    modalTitle: document.getElementById('modalTitle'),
    customerForm: document.getElementById('customerForm'),
    customerId: document.getElementById('customerId'),
    customerName: document.getElementById('customerName'),
    customerPhone: document.getElementById('customerPhone'),
    closeModal: document.getElementById('closeModal'),
    cancelBtn: document.getElementById('cancelBtn'),
    detailModal: document.getElementById('detailModal'),
    detailTitle: document.getElementById('detailTitle'),
    customerInfo: document.getElementById('customerInfo'),
    followUpsList: document.getElementById('followUpsList'),
    addFollowBtn: document.getElementById('addFollowBtn'),
    closeDetailModal: document.getElementById('closeDetailModal'),
    followUpModal: document.getElementById('followUpModal'),
    followUpModalTitle: document.getElementById('followUpModalTitle'),
    followUpForm: document.getElementById('followUpForm'),
    followUpId: document.getElementById('followUpId'),
    followUpCustomerId: document.getElementById('followUpCustomerId'),
    followDate: document.getElementById('followDate'),
    nextFollowDate: document.getElementById('nextFollowDate'),
    nextFollowTime: document.getElementById('nextFollowTime'),
    followContent: document.getElementById('followContent'),
    closeFollowUpModal: document.getElementById('closeFollowUpModal'),
    cancelFollowUpBtn: document.getElementById('cancelFollowUpBtn'),
    notificationBtn: document.getElementById('notificationBtn'),
    toast: document.getElementById('toast'),
    voiceBtn: document.getElementById('voiceBtn'),
    voiceStatus: document.getElementById('voiceStatus'),
    markAsClosed: document.getElementById('markAsClosed'),
    customersTab: document.getElementById('customersTab'),
    dashboardTab: document.getElementById('dashboardTab'),
    navTabs: document.querySelectorAll('.nav-tab'),
    dashboardNewCustomers: document.getElementById('dashboardNewCustomers'),
    dashboardFollowUps: document.getElementById('dashboardFollowUps'),
    dashboardClosed: document.getElementById('dashboardClosed'),
    dashboardConversion: document.getElementById('dashboardConversion')
};

function showToast(message, type = 'success') {
    elements.toast.textContent = message;
    elements.toast.className = `toast show ${type}`;
    setTimeout(() => {
        elements.toast.classList.remove('show');
    }, 3000);
}

async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const config = {
        headers: {
            'Content-Type': 'application/json'
        },
        ...options
    };
    
    if (options.body) {
        config.body = JSON.stringify(options.body);
    }
    
    try {
        const response = await fetch(url, config);
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.message || '请求失败');
        }
        
        return data;
    } catch (error) {
        console.error('API请求错误:', error);
        throw error;
    }
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getTodayString() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function isToday(dateStr) {
    if (!dateStr) return false;
    return formatDate(dateStr) === getTodayString();
}

function isOverdue(dateStr) {
    if (!dateStr) return false;
    const date = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return date < today;
}

function isWithinWeek(dateStr) {
    if (!dateStr) return false;
    const date = new Date(dateStr);
    const today = new Date();
    const weekLater = new Date();
    weekLater.setDate(weekLater.getDate() + 7);
    
    today.setHours(0, 0, 0, 0);
    weekLater.setHours(23, 59, 59, 999);
    
    return date >= today && date <= weekLater;
}

function isValidPhone(phone) {
    if (!phone || phone.trim() === '') {
        return true;
    }
    const cleanPhone = phone.trim().replace(/[\s\-]+/g, '');
    const phoneRegex = /^1[3-9]\d{9}$/;
    return phoneRegex.test(cleanPhone);
}

async function requestNotificationPermission() {
    if (!('Notification' in window)) {
        showToast('您的浏览器不支持通知功能', 'warning');
        return false;
    }
    
    if (Notification.permission === 'granted') {
        return true;
    }
    
    if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
            return true;
        }
    }
    
    showToast('通知权限被拒绝，请在浏览器设置中开启', 'warning');
    return false;
}

function sendNotification(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
        return;
    }
    
    const notification = new Notification(title, {
        body: body,
        icon: '🔔',
        tag: 'crm-reminder'
    });
    
    notification.onclick = () => {
        window.focus();
        notification.close();
    };
    
    setTimeout(() => notification.close(), 5000);
}

function updateNotificationButton() {
    if ('Notification' in window) {
        if (Notification.permission === 'granted') {
            elements.notificationBtn.classList.add('enabled');
            elements.notificationBtn.textContent = '🔔 通知已开';
            notificationEnabled = true;
        } else {
            elements.notificationBtn.classList.remove('enabled');
            elements.notificationBtn.textContent = '🔔 通知';
            notificationEnabled = false;
        }
    }
}

async function toggleNotification() {
    if (!('Notification' in window)) {
        showToast('您的浏览器不支持通知功能', 'warning');
        return;
    }
    
    if (Notification.permission === 'granted') {
        showToast('通知已开启，如需关闭请在浏览器设置中操作', 'warning');
        return;
    }
    
    const granted = await requestNotificationPermission();
    if (granted) {
        updateNotificationButton();
        showToast('通知已开启，到点会提醒您跟进客户', 'success');
        startNotificationCheck();
    }
}

async function checkAndSendReminders() {
    if (!notificationEnabled) return;
    
    try {
        const result = await apiRequest('/customers?page=1&pageSize=100&filter=today');
        if (!result.success) return;
        
        const now = new Date();
        
        result.data.forEach(customer => {
            if (customer.latest_next_follow_time) {
                const reminderTime = customer.latest_next_follow_time;
                if (Math.abs(now.getHours() - parseInt(reminderTime.split(':')[0])) <= 1 &&
                    Math.abs(now.getMinutes() - parseInt(reminderTime.split(':')[1])) <= 5) {
                    sendNotification(
                        `客户跟进提醒：${customer.name}`,
                        `现在是跟进时间，请联系 ${customer.name}${customer.phone ? '，电话：' + customer.phone : ''}`
                    );
                }
            }
        });
    } catch (error) {
        console.error('检查提醒失败:', error);
    }
}

function startNotificationCheck() {
    if (notificationCheckInterval) {
        clearInterval(notificationCheckInterval);
    }
    
    notificationCheckInterval = setInterval(checkAndSendReminders, 60000);
    
    checkAndSendReminders();
}

function switchTab(tabName) {
    elements.navTabs.forEach(tab => {
        tab.classList.remove('active');
        if (tab.dataset.tab === tabName) {
            tab.classList.add('active');
        }
    });
    
    if (tabName === 'customers') {
        elements.customersTab.style.display = 'block';
        elements.dashboardTab.style.display = 'none';
    } else {
        elements.customersTab.style.display = 'none';
        elements.dashboardTab.style.display = 'block';
        loadDashboardData();
    }
}

async function loadTags() {
    try {
        const result = await apiRequest('/tags');
        if (result.success) {
            allTags = result.data;
            renderTagFilter();
        }
    } catch (error) {
        console.error('加载标签失败:', error);
    }
}

function renderTagFilter() {
    let html = '<option value="">全部标签</option>';
    
    allTags.forEach(tag => {
        html += `<option value="${tag.id}">${tag.name}</option>`;
    });
    
    elements.tagFilterSelect.innerHTML = html;
}

function renderTagGroups(customerTags = []) {
    const customerTagIds = customerTags.map(t => t.id);
    
    const insuranceTags = allTags.filter(t => t.category === 'insurance');
    const intentTags = allTags.filter(t => t.category === 'intent');
    const statusTags = allTags.filter(t => t.category === 'status');
    
    function renderTagList(tags, containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        let html = '';
        tags.forEach(tag => {
            const isSelected = customerTagIds.includes(tag.id);
            html += `
                <span class="tag-item ${isSelected ? 'selected' : ''}" 
                      data-id="${tag.id}" 
                      data-name="${tag.name}"
                      style="--tag-color: ${tag.color}">
                    ${tag.name}
                </span>
            `;
        });
        container.innerHTML = html;
        
        container.querySelectorAll('.tag-item').forEach(item => {
            item.style.setProperty('--tag-color', item.dataset.id ? allTags.find(t => t.id === parseInt(item.dataset.id))?.color : '#4a6fa5');
            item.addEventListener('click', () => {
                item.classList.toggle('selected');
            });
        });
    }
    
    renderTagList(insuranceTags, 'insuranceTags');
    renderTagList(intentTags, 'intentTags');
    renderTagList(statusTags, 'statusTags');
}

function getSelectedTagIds() {
    const selectedTags = document.querySelectorAll('.tag-item.selected');
    return Array.from(selectedTags).map(tag => parseInt(tag.dataset.id));
}

function initVoiceRecognition() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        if (elements.voiceBtn) {
            elements.voiceBtn.style.display = 'none';
        }
        return;
    }
    
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'zh-CN';
    
    recognition.onstart = () => {
        isListening = true;
        if (elements.voiceBtn) {
            elements.voiceBtn.classList.add('active');
        }
        if (elements.voiceStatus) {
            elements.voiceStatus.style.display = 'flex';
        }
    };
    
    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        if (elements.followContent) {
            elements.followContent.value += (elements.followContent.value ? '\n' : '') + transcript;
        }
    };
    
    recognition.onend = () => {
        isListening = false;
        if (elements.voiceBtn) {
            elements.voiceBtn.classList.remove('active');
        }
        if (elements.voiceStatus) {
            elements.voiceStatus.style.display = 'none';
        }
    };
    
    recognition.onerror = (event) => {
        console.error('语音识别错误:', event.error);
        isListening = false;
        if (elements.voiceBtn) {
            elements.voiceBtn.classList.remove('active');
        }
        if (elements.voiceStatus) {
            elements.voiceStatus.style.display = 'none';
        }
        showToast('语音识别失败，请重试', 'error');
    };
}

function toggleVoiceRecognition() {
    if (!recognition) {
        showToast('您的浏览器不支持语音识别', 'warning');
        return;
    }
    
    if (isListening) {
        recognition.stop();
    } else {
        recognition.start();
    }
}

async function loadStats() {
    try {
        const result = await apiRequest('/stats');
        if (result.success) {
            elements.totalCustomers.textContent = result.data.totalCustomers;
            elements.todayFollow.textContent = result.data.todayFollowCount;
            elements.weekFollow.textContent = result.data.weekFollowCount;
        }
    } catch (error) {
        console.error('加载统计数据失败:', error);
    }
}

async function loadDashboardData() {
    try {
        const result = await apiRequest('/dashboard/stats');
        if (result.success) {
            const data = result.data;
            
            elements.dashboardNewCustomers.textContent = data.summary.new_customers;
            elements.dashboardFollowUps.textContent = data.summary.follow_ups_count;
            elements.dashboardClosed.textContent = data.summary.closed_customers;
            elements.dashboardConversion.textContent = data.summary.conversion_rate + '%';
            
            renderDailyChart(data.daily_data);
            renderInsuranceChart(data.insurance_stats);
            renderIntentChart(data.intent_stats);
        }
    } catch (error) {
        console.error('加载统计数据失败:', error);
        showToast('加载统计数据失败', 'error');
    }
}

function renderDailyChart(dailyData) {
    const ctx = document.getElementById('dailyChart').getContext('2d');
    
    if (dailyChart) {
        dailyChart.destroy();
    }
    
    const labels = dailyData.map(d => d.day + '日');
    const newCustomers = dailyData.map(d => d.new_customers);
    const followUps = dailyData.map(d => d.follow_ups);
    
    dailyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: '新增客户',
                    data: newCustomers,
                    backgroundColor: 'rgba(74, 111, 165, 0.7)',
                    borderColor: 'rgba(74, 111, 165, 1)',
                    borderWidth: 1
                },
                {
                    label: '跟进次数',
                    data: followUps,
                    backgroundColor: 'rgba(40, 167, 69, 0.7)',
                    borderColor: 'rgba(40, 167, 69, 1)',
                    borderWidth: 1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true
                }
            },
            plugins: {
                legend: {
                    position: 'top'
                }
            }
        }
    });
}

function renderInsuranceChart(insuranceStats) {
    const ctx = document.getElementById('insuranceChart').getContext('2d');
    
    if (insuranceChart) {
        insuranceChart.destroy();
    }
    
    const validStats = insuranceStats.filter(s => s.count > 0);
    
    if (validStats.length === 0) {
        validStats.push({ name: '暂无数据', count: 1, color: '#ccc' });
    }
    
    insuranceChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: validStats.map(s => s.name),
            datasets: [{
                data: validStats.map(s => s.count),
                backgroundColor: validStats.map(s => s.color),
                borderWidth: 2,
                borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

function renderIntentChart(intentStats) {
    const ctx = document.getElementById('intentChart').getContext('2d');
    
    if (intentChart) {
        intentChart.destroy();
    }
    
    const validStats = intentStats.filter(s => s.count > 0);
    
    if (validStats.length === 0) {
        validStats.push({ name: '暂无数据', count: 1, color: '#ccc' });
    }
    
    intentChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: validStats.map(s => s.name),
            datasets: [{
                data: validStats.map(s => s.count),
                backgroundColor: validStats.map(s => s.color),
                borderWidth: 2,
                borderColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

function renderCustomerList(customers) {
    if (customers.length === 0) {
        elements.customerList.innerHTML = `
            <div class="empty-state">
                <p>暂无客户数据</p>
                <p style="margin-top: 10px; font-size: 0.9rem; color: #666;">点击上方"添加客户"按钮开始录入</p>
            </div>
        `;
        return;
    }
    
    elements.customerList.innerHTML = customers.map(customer => {
        let itemClass = '';
        let badgeHtml = '';
        
        if (customer.is_overdue) {
            itemClass = 'overdue';
            badgeHtml = '<span class="follow-badge badge-overdue">已逾期</span>';
        } else if (customer.is_today_follow) {
            itemClass = 'today-follow';
            badgeHtml = '<span class="follow-badge badge-today">今日跟进</span>';
        } else if (customer.is_week_follow) {
            itemClass = 'week-follow';
            badgeHtml = '<span class="follow-badge badge-week">本周跟进</span>';
        }
        
        let latestFollowHtml = '';
        if (customer.latest_content || customer.latest_next_follow_date) {
            let nextFollowClass = '';
            let nextFollowText = '';
            
            if (customer.latest_next_follow_date) {
                if (isOverdue(customer.latest_next_follow_date)) {
                    nextFollowClass = 'overdue';
                    nextFollowText = '已逾期';
                } else if (isToday(customer.latest_next_follow_date)) {
                    nextFollowClass = 'today';
                    nextFollowText = '今日';
                }
            }
            
            let timeDisplay = '';
            if (customer.latest_next_follow_time) {
                timeDisplay = ` ${customer.latest_next_follow_time}`;
            }
            
            latestFollowHtml = `
                <div class="latest-follow">
                    ${customer.latest_content ? `<div><span class="follow-date">最近跟进：</span>${customer.latest_content}</div>` : ''}
                    ${customer.latest_next_follow_date ? `
                        <div class="next-follow ${nextFollowClass}">
                            <span class="follow-date">下次跟进：</span>
                            <span class="date">${formatDate(customer.latest_next_follow_date)}${timeDisplay}</span>
                            ${nextFollowText ? `<span style="margin-left: 8px; font-weight: 600;">(${nextFollowText})</span>` : ''}
                        </div>
                    ` : ''}
                </div>
            `;
        }
        
        let tagsHtml = '';
        if (customer.tags && customer.tags.length > 0) {
            tagsHtml = '<div class="customer-tags">';
            customer.tags.forEach(tag => {
                tagsHtml += `<span class="customer-tag" style="background-color: ${tag.color};">${tag.name}</span>`;
            });
            tagsHtml += '</div>';
        }
        
        return `
            <div class="customer-item ${itemClass}" data-id="${customer.id}">
                <div class="customer-header">
                    <div>
                        <span class="customer-name">${escapeHtml(customer.name)}</span>
                        ${customer.is_closed ? '<span style="margin-left: 8px; padding: 2px 8px; background: #28a745; color: white; border-radius: 4px; font-size: 0.8rem;">已成交</span>' : ''}
                        ${badgeHtml}
                    </div>
                    <div class="customer-actions" onclick="event.stopPropagation();">
                        <button class="edit-btn" onclick="editCustomer(${customer.id})">编辑</button>
                        <button class="delete-btn" onclick="deleteCustomer(${customer.id})">删除</button>
                    </div>
                </div>
                <div class="customer-info-row">
                    ${customer.phone ? `<div class="customer-phone">电话：${escapeHtml(customer.phone)}</div>` : ''}
                </div>
                ${tagsHtml}
                ${latestFollowHtml}
            </div>
        `;
    }).join('');
    
    document.querySelectorAll('.customer-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (e.target.closest('.customer-actions')) return;
            const id = item.dataset.id;
            showCustomerDetail(parseInt(id));
        });
    });
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function renderPagination(pagination) {
    if (pagination.totalPages <= 1) {
        elements.pagination.innerHTML = '';
        return;
    }
    
    let html = `
        <button onclick="loadCustomers(${pagination.page - 1})" ${pagination.page <= 1 ? 'disabled' : ''}>上一页</button>
        <span class="page-info">第 ${pagination.page} / ${pagination.totalPages} 页</span>
        <button onclick="loadCustomers(${pagination.page + 1})" ${pagination.page >= pagination.totalPages ? 'disabled' : ''}>下一页</button>
    `;
    
    elements.pagination.innerHTML = html;
}

async function loadCustomers(page = 1) {
    currentPage = page;
    
    try {
        let url = `/customers?page=${page}&pageSize=${pageSize}`;
        
        if (currentSearch) {
            url += `&search=${encodeURIComponent(currentSearch)}`;
        }
        
        if (currentFilter) {
            url += `&filter=${currentFilter}`;
        }
        
        if (currentTagFilter) {
            url += `&tag_id=${currentTagFilter}`;
        }
        
        const result = await apiRequest(url);
        
        if (result.success) {
            for (let customer of result.data) {
                try {
                    const tagsResult = await apiRequest(`/customers/${customer.id}/tags`);
                    if (tagsResult.success) {
                        customer.tags = tagsResult.data;
                    }
                } catch (e) {
                    customer.tags = [];
                }
            }
            
            renderCustomerList(result.data);
            renderPagination(result.pagination);
        }
    } catch (error) {
        elements.customerList.innerHTML = `<div class="loading">加载失败，请稍后重试</div>`;
        showToast('加载客户列表失败', 'error');
    }
}

function openAddCustomerModal() {
    elements.modalTitle.textContent = '添加客户';
    elements.customerId.value = '';
    elements.customerName.value = '';
    elements.customerPhone.value = '';
    renderTagGroups([]);
    elements.customerModal.classList.add('active');
    elements.customerName.focus();
}

async function editCustomer(id) {
    event.stopPropagation();
    
    try {
        const result = await apiRequest(`/customers/${id}`);
        const tagsResult = await apiRequest(`/customers/${id}/tags`);
        
        if (result.success) {
            elements.modalTitle.textContent = '编辑客户';
            elements.customerId.value = result.data.id;
            elements.customerName.value = result.data.name;
            elements.customerPhone.value = result.data.phone || '';
            renderTagGroups(tagsResult.success ? tagsResult.data : []);
            elements.customerModal.classList.add('active');
        }
    } catch (error) {
        showToast('获取客户信息失败', 'error');
    }
}

async function deleteCustomer(id) {
    event.stopPropagation();
    
    if (!confirm('确定要删除该客户吗？所有跟进记录也将被删除。')) {
        return;
    }
    
    try {
        const result = await apiRequest(`/customers/${id}`, {
            method: 'DELETE'
        });
        
        if (result.success) {
            showToast('删除成功', 'success');
            loadStats();
            loadCustomers(currentPage);
        }
    } catch (error) {
        showToast('删除失败', 'error');
    }
}

async function showCustomerDetail(id) {
    currentCustomerId = id;
    
    try {
        const result = await apiRequest(`/customers/${id}`);
        const tagsResult = await apiRequest(`/customers/${id}/tags`);
        
        if (result.success) {
            const customer = result.data;
            const tags = tagsResult.success ? tagsResult.data : [];
            
            elements.detailTitle.textContent = `客户详情 - ${escapeHtml(customer.name)}`;
            
            let tagsHtml = '';
            if (tags.length > 0) {
                tagsHtml = '<div class="info-row"><span class="label">标签：</span><span class="value">';
                tags.forEach(tag => {
                    tagsHtml += `<span class="customer-tag" style="background-color: ${tag.color}; display: inline-block; margin-right: 5px;">${tag.name}</span>`;
                });
                tagsHtml += '</span></div>';
            }
            
            elements.customerInfo.innerHTML = `
                <h3>${escapeHtml(customer.name)}${customer.is_closed ? '<span style="margin-left: 10px; padding: 2px 8px; background: #28a745; color: white; border-radius: 4px; font-size: 0.8rem;">已成交</span>' : ''}</h3>
                <div class="info-row">
                    <span class="label">电话：</span>
                    <span class="value">${escapeHtml(customer.phone) || '未填写'}</span>
                </div>
                ${tagsHtml}
                <div class="info-row">
                    <span class="label">创建时间：</span>
                    <span class="value">${customer.created_at || ''}</span>
                </div>
            `;
            
            renderFollowUps(customer.follow_ups || []);
            
            elements.detailModal.classList.add('active');
        }
    } catch (error) {
        showToast('获取客户详情失败', 'error');
    }
}

function renderFollowUps(followUps) {
    if (followUps.length === 0) {
        elements.followUpsList.innerHTML = `
            <div class="empty-state" style="padding: 20px;">
                <p>暂无跟进记录</p>
            </div>
        `;
        return;
    }
    
    elements.followUpsList.innerHTML = followUps.map(fu => {
        let nextFollowHtml = '';
        if (fu.next_follow_date) {
            let highlightClass = '';
            let highlightText = '';
            
            if (isOverdue(fu.next_follow_date)) {
                highlightClass = 'overdue';
                highlightText = '（已逾期）';
            } else if (isToday(fu.next_follow_date)) {
                highlightClass = 'highlight';
                highlightText = '（今日）';
            }
            
            let timeDisplay = '';
            if (fu.next_follow_time) {
                timeDisplay = ` ${fu.next_follow_time}`;
            }
            
            nextFollowHtml = `
                <div class="next-follow-date">
                    下次跟进：<span class="${highlightClass}">${formatDate(fu.next_follow_date)}${timeDisplay}${highlightText}</span>
                </div>
            `;
        }
        
        return `
            <div class="follow-up-item">
                <div class="follow-up-header">
                    <span class="follow-up-date">${formatDate(fu.follow_date)}</span>
                    ${nextFollowHtml}
                </div>
                ${fu.content ? `<div class="follow-up-content">${escapeHtml(fu.content)}</div>` : ''}
                <div class="follow-up-actions">
                    <button class="edit-btn" onclick="editFollowUp(${fu.id})">编辑</button>
                    <button class="delete-btn" onclick="deleteFollowUp(${fu.id})">删除</button>
                </div>
            </div>
        `;
    }).join('');
}

function openAddFollowUpModal() {
    elements.followUpModalTitle.textContent = '添加跟进记录';
    elements.followUpId.value = '';
    elements.followUpCustomerId.value = currentCustomerId;
    elements.followDate.value = getTodayString();
    elements.nextFollowDate.value = '';
    elements.nextFollowTime.value = '09:00';
    elements.followContent.value = '';
    elements.markAsClosed.checked = false;
    elements.followUpModal.classList.add('active');
    elements.followContent.focus();
}

async function editFollowUp(id) {
    try {
        const result = await apiRequest(`/customers/${currentCustomerId}/follow-ups`);
        
        if (result.success) {
            const followUp = result.data.find(f => f.id === id);
            
            if (followUp) {
                elements.followUpModalTitle.textContent = '编辑跟进记录';
                elements.followUpId.value = followUp.id;
                elements.followUpCustomerId.value = currentCustomerId;
                elements.followDate.value = formatDate(followUp.follow_date);
                elements.nextFollowDate.value = followUp.next_follow_date ? formatDate(followUp.next_follow_date) : '';
                elements.nextFollowTime.value = followUp.next_follow_time || '09:00';
                elements.followContent.value = followUp.content || '';
                elements.markAsClosed.checked = false;
                elements.followUpModal.classList.add('active');
            }
        }
    } catch (error) {
        showToast('获取跟进记录失败', 'error');
    }
}

async function deleteFollowUp(id) {
    if (!confirm('确定要删除该跟进记录吗？')) {
        return;
    }
    
    try {
        const result = await apiRequest(`/follow-ups/${id}`, {
            method: 'DELETE'
        });
        
        if (result.success) {
            showToast('删除成功', 'success');
            loadStats();
            showCustomerDetail(currentCustomerId);
        }
    } catch (error) {
        showToast('删除失败', 'error');
    }
}

function closeAllModals() {
    elements.customerModal.classList.remove('active');
    elements.detailModal.classList.remove('active');
    elements.followUpModal.classList.remove('active');
}

function initEventListeners() {
    elements.navTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            switchTab(tab.dataset.tab);
        });
    });
    
    elements.notificationBtn.addEventListener('click', toggleNotification);
    elements.addCustomerBtn.addEventListener('click', openAddCustomerModal);
    
    elements.searchBtn.addEventListener('click', () => {
        currentSearch = elements.searchInput.value.trim();
        currentPage = 1;
        loadCustomers();
    });
    
    elements.searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            currentSearch = elements.searchInput.value.trim();
            currentPage = 1;
            loadCustomers();
        }
    });
    
    elements.filterSelect.addEventListener('change', () => {
        currentFilter = elements.filterSelect.value;
        currentPage = 1;
        loadCustomers();
    });
    
    elements.tagFilterSelect.addEventListener('change', () => {
        currentTagFilter = elements.tagFilterSelect.value;
        currentPage = 1;
        loadCustomers();
    });
    
    elements.customerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const id = elements.customerId.value;
        const name = elements.customerName.value.trim();
        const phone = elements.customerPhone.value.trim();
        const tagIds = getSelectedTagIds();
        
        if (!name) {
            showToast('请输入客户姓名', 'warning');
            return;
        }
        
        if (!isValidPhone(phone)) {
            showToast('手机号格式不正确，必须是11位有效手机号', 'warning');
            return;
        }
        
        const cleanPhone = phone ? phone.trim().replace(/[\s\-]+/g, '') : '';
        
        try {
            let result;
            
            if (id) {
                result = await apiRequest(`/customers/${id}`, {
                    method: 'PUT',
                    body: { name, phone: cleanPhone }
                });
            } else {
                result = await apiRequest('/customers', {
                    method: 'POST',
                    body: { name, phone: cleanPhone }
                });
            }
            
            if (result.success && tagIds.length > 0) {
                const customerId = id || result.data.id;
                await apiRequest(`/customers/${customerId}/tags`, {
                    method: 'POST',
                    body: { tag_ids: tagIds }
                });
            }
            
            if (result.success) {
                showToast(id ? '更新成功' : '添加成功', 'success');
                closeAllModals();
                loadStats();
                loadCustomers(currentPage);
            }
        } catch (error) {
            showToast(error.message || '操作失败', 'error');
        }
    });
    
    elements.followUpForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const id = elements.followUpId.value;
        const customerId = elements.followUpCustomerId.value;
        const followDate = elements.followDate.value;
        const nextFollowDate = elements.nextFollowDate.value || null;
        const nextFollowTime = elements.nextFollowDate.value ? elements.nextFollowTime.value : null;
        const content = elements.followContent.value.trim();
        const markAsClosed = elements.markAsClosed.checked;
        
        if (!followDate) {
            showToast('请选择跟进日期', 'warning');
            return;
        }
        
        try {
            let result;
            
            if (id) {
                result = await apiRequest(`/follow-ups/${id}`, {
                    method: 'PUT',
                    body: { content, follow_date: followDate, next_follow_date: nextFollowDate, next_follow_time: nextFollowTime }
                });
            } else {
                result = await apiRequest(`/customers/${customerId}/follow-ups`, {
                    method: 'POST',
                    body: { content, follow_date: followDate, next_follow_date: nextFollowDate, next_follow_time: nextFollowTime }
                });
            }
            
            if (result.success && markAsClosed) {
                await apiRequest(`/customers/${customerId}/close`, {
                    method: 'PUT'
                });
            }
            
            if (result.success) {
                showToast(id ? '更新成功' : '添加成功', 'success');
                closeAllModals();
                loadStats();
                showCustomerDetail(parseInt(customerId));
            }
        } catch (error) {
            showToast(error.message || '操作失败', 'error');
        }
    });
    
    if (elements.voiceBtn) {
        elements.voiceBtn.addEventListener('click', toggleVoiceRecognition);
    }
    
    elements.addFollowBtn.addEventListener('click', openAddFollowUpModal);
    
    elements.closeModal.addEventListener('click', closeAllModals);
    elements.cancelBtn.addEventListener('click', closeAllModals);
    
    elements.closeDetailModal.addEventListener('click', closeAllModals);
    
    elements.closeFollowUpModal.addEventListener('click', closeAllModals);
    elements.cancelFollowUpBtn.addEventListener('click', closeAllModals);
    
    [elements.customerModal, elements.detailModal, elements.followUpModal].forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeAllModals();
            }
        });
    });
}

async function init() {
    initEventListeners();
    initVoiceRecognition();
    updateNotificationButton();
    
    await loadTags();
    
    if ('Notification' in window && Notification.permission === 'granted') {
        startNotificationCheck();
    }
    
    await loadStats();
    await loadCustomers();
}

document.addEventListener('DOMContentLoaded', init);
