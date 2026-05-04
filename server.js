const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

let db;
const DB_PATH = './crm.db';

function initDefaultTags() {
    const defaultTags = [
        { name: '人寿险', category: 'insurance', color: '#4a6fa5' },
        { name: '健康险', category: 'insurance', color: '#28a745' },
        { name: '车险', category: 'insurance', color: '#ffc107' },
        { name: '意外险', category: 'insurance', color: '#dc3545' },
        { name: '教育险', category: 'insurance', color: '#6f42c1' },
        { name: '养老险', category: 'insurance', color: '#17a2b8' },
        { name: '高意向', category: 'intent', color: '#28a745' },
        { name: '中意向', category: 'intent', color: '#ffc107' },
        { name: '低意向', category: 'intent', color: '#dc3545' },
        { name: '已成交', category: 'status', color: '#28a745' },
        { name: '跟进中', category: 'status', color: '#4a6fa5' },
        { name: '已流失', category: 'status', color: '#6c757d' }
    ];
    
    defaultTags.forEach(tag => {
        db.run(
            'INSERT INTO tags (name, category, color, sort_order) VALUES (?, ?, ?, ?)',
            [tag.name, tag.category, tag.color, defaultTags.indexOf(tag)]
        );
    });
    
    saveDatabase();
}

async function initDatabase() {
    const SQL = await initSqlJs();
    
    if (fs.existsSync(DB_PATH)) {
        const fileBuffer = fs.readFileSync(DB_PATH);
        db = new SQL.Database(fileBuffer);
        
        try {
            db.run(`ALTER TABLE follow_ups ADD COLUMN next_follow_time TEXT`);
            saveDatabase();
            console.log('已添加 next_follow_time 列');
        } catch (e) {
            console.log('next_follow_time 列已存在，跳过添加');
        }
        
        try {
            db.run(`ALTER TABLE customers ADD COLUMN is_closed INTEGER DEFAULT 0`);
            saveDatabase();
            console.log('已添加 is_closed 列');
        } catch (e) {
            console.log('is_closed 列已存在，跳过添加');
        }
        
        try {
            db.run(`ALTER TABLE customers ADD COLUMN closed_at TEXT`);
            saveDatabase();
            console.log('已添加 closed_at 列');
        } catch (e) {
            console.log('closed_at 列已存在，跳过添加');
        }
        
        try {
            db.run(`
                CREATE TABLE tags (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    category TEXT NOT NULL,
                    color TEXT DEFAULT '#4a6fa5',
                    sort_order INTEGER DEFAULT 0,
                    created_at TEXT DEFAULT (datetime('now', 'localtime'))
                )
            `);
            saveDatabase();
            console.log('已创建 tags 表');
            initDefaultTags();
            console.log('已初始化默认标签');
        } catch (e) {
            console.log('tags 表已存在，跳过创建');
        }
        
        try {
            db.run(`
                CREATE TABLE customer_tags (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    customer_id INTEGER NOT NULL,
                    tag_id INTEGER NOT NULL,
                    created_at TEXT DEFAULT (datetime('now', 'localtime')),
                    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
                    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE,
                    UNIQUE(customer_id, tag_id)
                )
            `);
            saveDatabase();
            console.log('已创建 customer_tags 表');
        } catch (e) {
            console.log('customer_tags 表已存在，跳过创建');
        }
    } else {
        db = new SQL.Database();
        
        db.run(`
            CREATE TABLE customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT,
                is_closed INTEGER DEFAULT 0,
                closed_at TEXT,
                created_at TEXT DEFAULT (datetime('now', 'localtime')),
                updated_at TEXT DEFAULT (datetime('now', 'localtime'))
            )
        `);
        
        db.run(`
            CREATE TABLE follow_ups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER NOT NULL,
                content TEXT,
                follow_date TEXT NOT NULL,
                next_follow_date TEXT,
                next_follow_time TEXT,
                created_at TEXT DEFAULT (datetime('now', 'localtime')),
                FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
            )
        `);
        
        db.run(`
            CREATE TABLE tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                color TEXT DEFAULT '#4a6fa5',
                sort_order INTEGER DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now', 'localtime'))
            )
        `);
        
        db.run(`
            CREATE TABLE customer_tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER NOT NULL,
                tag_id INTEGER NOT NULL,
                created_at TEXT DEFAULT (datetime('now', 'localtime')),
                FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
                FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE,
                UNIQUE(customer_id, tag_id)
            )
        `);
        
        saveDatabase();
        
        initDefaultTags();
        console.log('已初始化默认标签');
    }
}

function saveDatabase() {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
}

function formatDate(dateStr) {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return date.toISOString().split('T')[0];
}

function isValidPhone(phone) {
    if (!phone || phone.trim() === '') {
        return true;
    }
    const cleanPhone = phone.trim().replace(/[\s\-]+/g, '');
    const phoneRegex = /^1[3-9]\d{9}$/;
    return phoneRegex.test(cleanPhone);
}

function isToday(dateStr) {
    if (!dateStr) return false;
    const today = new Date().toISOString().split('T')[0];
    return dateStr === today;
}

function isWithinDays(dateStr, days) {
    if (!dateStr) return false;
    const date = new Date(dateStr);
    const now = new Date();
    const diffTime = date - now;
    const diffDays = diffTime / (1000 * 60 * 60 * 24);
    return diffDays >= 0 && diffDays <= days;
}

app.get('/api/customers', (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const pageSize = parseInt(req.query.pageSize) || 10;
        const search = req.query.search || '';
        const filter = req.query.filter || '';
        const tagId = req.query.tag_id || '';
        
        const offset = (page - 1) * pageSize;
        
        let countQuery = 'SELECT COUNT(*) as total FROM customers c WHERE 1=1';
        let dataQuery = `
            SELECT c.*, 
                   (SELECT f.next_follow_date FROM follow_ups f 
                    WHERE f.customer_id = c.id 
                    ORDER BY f.created_at DESC LIMIT 1) as latest_next_follow_date,
                   (SELECT f.next_follow_time FROM follow_ups f 
                    WHERE f.customer_id = c.id 
                    ORDER BY f.created_at DESC LIMIT 1) as latest_next_follow_time,
                   (SELECT f.content FROM follow_ups f 
                    WHERE f.customer_id = c.id 
                    ORDER BY f.created_at DESC LIMIT 1) as latest_content
            FROM customers c 
            WHERE 1=1
        `;
        let params = [];
        let countParams = [];
        
        if (tagId) {
            dataQuery = `
                SELECT DISTINCT c.*, 
                       (SELECT f.next_follow_date FROM follow_ups f 
                        WHERE f.customer_id = c.id 
                        ORDER BY f.created_at DESC LIMIT 1) as latest_next_follow_date,
                       (SELECT f.next_follow_time FROM follow_ups f 
                        WHERE f.customer_id = c.id 
                        ORDER BY f.created_at DESC LIMIT 1) as latest_next_follow_time,
                       (SELECT f.content FROM follow_ups f 
                        WHERE f.customer_id = c.id 
                        ORDER BY f.created_at DESC LIMIT 1) as latest_content
                FROM customers c 
                JOIN customer_tags ct ON c.id = ct.customer_id
                WHERE ct.tag_id = ?
            `;
            countQuery = `
                SELECT COUNT(DISTINCT c.id) as total 
                FROM customers c 
                JOIN customer_tags ct ON c.id = ct.customer_id
                WHERE ct.tag_id = ?
            `;
            params = [tagId];
            countParams = [tagId];
        }
        
        if (search) {
            const searchParam = `%${search}%`;
            dataQuery += ' AND (c.name LIKE ? OR c.phone LIKE ?)';
            countQuery += ' AND (name LIKE ? OR phone LIKE ?)';
            params.push(searchParam, searchParam);
            countParams.push(searchParam, searchParam);
        }
        
        const today = new Date().toISOString().split('T')[0];
        const weekLater = new Date();
        weekLater.setDate(weekLater.getDate() + 7);
        const weekLaterStr = weekLater.toISOString().split('T')[0];
        
        if (filter === 'today') {
            dataQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = c.id AND f.next_follow_date = ?)`;
            countQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = customers.id AND f.next_follow_date = ?)`;
            params.push(today);
            countParams.push(today);
        } else if (filter === 'week') {
            dataQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = c.id AND f.next_follow_date >= ? AND f.next_follow_date <= ?)`;
            countQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = customers.id AND f.next_follow_date >= ? AND f.next_follow_date <= ?)`;
            params.push(today, weekLaterStr);
            countParams.push(today, weekLaterStr);
        } else if (filter === 'overdue') {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toISOString().split('T')[0];
            dataQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = c.id AND f.next_follow_date <= ?)`;
            countQuery += ` AND EXISTS (SELECT 1 FROM follow_ups f WHERE f.customer_id = customers.id AND f.next_follow_date <= ?)`;
            params.push(yesterdayStr);
            countParams.push(yesterdayStr);
        }
        
        dataQuery += ' ORDER BY c.updated_at DESC LIMIT ? OFFSET ?';
        params.push(pageSize, offset);
        
        const countResult = db.exec(countQuery, countParams);
        const total = countResult.length > 0 ? countResult[0].values[0][0] : 0;
        
        const dataResult = db.exec(dataQuery, params);
        const customers = [];
        
        if (dataResult.length > 0) {
            const columns = dataResult[0].columns;
            dataResult[0].values.forEach(row => {
                const customer = {};
                columns.forEach((col, index) => {
                    customer[col] = row[index];
                });
                
                customer.is_today_follow = isToday(customer.latest_next_follow_date);
                customer.is_week_follow = isWithinDays(customer.latest_next_follow_date, 7);
                customer.is_overdue = customer.latest_next_follow_date && 
                    new Date(customer.latest_next_follow_date) < new Date(new Date().toISOString().split('T')[0]);
                
                customers.push(customer);
            });
        }
        
        res.json({
            success: true,
            data: customers,
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize)
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/customers/:id', (req, res) => {
    try {
        const result = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        
        if (result.length === 0 || result[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        const columns = result[0].columns;
        const customer = {};
        columns.forEach((col, index) => {
            customer[col] = result[0].values[0][index];
        });
        
        const followUpsResult = db.exec(
            'SELECT * FROM follow_ups WHERE customer_id = ? ORDER BY created_at DESC',
            [req.params.id]
        );
        
        const followUps = [];
        if (followUpsResult.length > 0) {
            const fuColumns = followUpsResult[0].columns;
            followUpsResult[0].values.forEach(row => {
                const fu = {};
                fuColumns.forEach((col, index) => {
                    fu[col] = row[index];
                });
                followUps.push(fu);
            });
        }
        
        customer.follow_ups = followUps;
        
        res.json({ success: true, data: customer });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/api/customers', (req, res) => {
    try {
        const { name, phone } = req.body;
        
        if (!name || name.trim() === '') {
            return res.status(400).json({ success: false, message: '客户姓名不能为空' });
        }
        
        if (!isValidPhone(phone)) {
            return res.status(400).json({ success: false, message: '手机号格式不正确，必须是11位有效手机号' });
        }
        
        const cleanPhone = phone ? phone.trim().replace(/[\s\-]+/g, '') : '';
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run(
            'INSERT INTO customers (name, phone, created_at, updated_at) VALUES (?, ?, ?, ?)',
            [name.trim(), cleanPhone, now, now]
        );
        
        saveDatabase();
        
        const result = db.exec('SELECT last_insert_rowid() as id');
        const id = result[0].values[0][0];
        
        res.status(201).json({
            success: true,
            data: { id, name: name.trim(), phone: cleanPhone, created_at: now, updated_at: now }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.put('/api/customers/:id', (req, res) => {
    try {
        const { name, phone } = req.body;
        
        if (!name || name.trim() === '') {
            return res.status(400).json({ success: false, message: '客户姓名不能为空' });
        }
        
        if (!isValidPhone(phone)) {
            return res.status(400).json({ success: false, message: '手机号格式不正确，必须是11位有效手机号' });
        }
        
        const checkResult = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        const cleanPhone = phone ? phone.trim().replace(/[\s\-]+/g, '') : '';
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run(
            'UPDATE customers SET name = ?, phone = ?, updated_at = ? WHERE id = ?',
            [name.trim(), cleanPhone, now, req.params.id]
        );
        
        saveDatabase();
        
        res.json({ success: true, message: '更新成功' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.delete('/api/customers/:id', (req, res) => {
    try {
        const checkResult = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        db.run('DELETE FROM follow_ups WHERE customer_id = ?', [req.params.id]);
        db.run('DELETE FROM customers WHERE id = ?', [req.params.id]);
        
        saveDatabase();
        
        res.json({ success: true, message: '删除成功' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/customers/:id/follow-ups', (req, res) => {
    try {
        const result = db.exec(
            'SELECT * FROM follow_ups WHERE customer_id = ? ORDER BY created_at DESC',
            [req.params.id]
        );
        
        const followUps = [];
        if (result.length > 0) {
            const columns = result[0].columns;
            result[0].values.forEach(row => {
                const fu = {};
                columns.forEach((col, index) => {
                    fu[col] = row[index];
                });
                followUps.push(fu);
            });
        }
        
        res.json({ success: true, data: followUps });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/api/customers/:id/follow-ups', (req, res) => {
    try {
        const { content, follow_date, next_follow_date, next_follow_time } = req.body;
        
        if (!follow_date) {
            return res.status(400).json({ success: false, message: '跟进日期不能为空' });
        }
        
        const checkResult = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run(
            'INSERT INTO follow_ups (customer_id, content, follow_date, next_follow_date, next_follow_time, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [req.params.id, content || '', formatDate(follow_date), next_follow_date ? formatDate(next_follow_date) : null, next_follow_time || null, now]
        );
        
        saveDatabase();
        
        const updateNow = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run('UPDATE customers SET updated_at = ? WHERE id = ?', [updateNow, req.params.id]);
        saveDatabase();
        
        const result = db.exec('SELECT last_insert_rowid() as id');
        const id = result[0].values[0][0];
        
        res.status(201).json({
            success: true,
            data: {
                id,
                customer_id: parseInt(req.params.id),
                content: content || '',
                follow_date: formatDate(follow_date),
                next_follow_date: next_follow_date ? formatDate(next_follow_date) : null,
                next_follow_time: next_follow_time || null,
                created_at: now
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.put('/api/follow-ups/:id', (req, res) => {
    try {
        const { content, follow_date, next_follow_date, next_follow_time } = req.body;
        
        const checkResult = db.exec('SELECT * FROM follow_ups WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '跟进记录不存在' });
        }
        
        const customerId = checkResult[0].values[0][1];
        
        let updateFields = [];
        let updateParams = [];
        
        if (content !== undefined) {
            updateFields.push('content = ?');
            updateParams.push(content || '');
        }
        
        if (follow_date !== undefined) {
            updateFields.push('follow_date = ?');
            updateParams.push(formatDate(follow_date));
        }
        
        if (next_follow_date !== undefined) {
            updateFields.push('next_follow_date = ?');
            updateParams.push(next_follow_date ? formatDate(next_follow_date) : null);
        }
        
        if (next_follow_time !== undefined) {
            updateFields.push('next_follow_time = ?');
            updateParams.push(next_follow_time || null);
        }
        
        if (updateFields.length === 0) {
            return res.status(400).json({ success: false, message: '没有需要更新的字段' });
        }
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        updateFields.push('created_at = ?');
        updateParams.push(now);
        
        updateParams.push(req.params.id);
        
        db.run(`UPDATE follow_ups SET ${updateFields.join(', ')} WHERE id = ?`, updateParams);
        
        const updateNow = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run('UPDATE customers SET updated_at = ? WHERE id = ?', [updateNow, customerId]);
        
        saveDatabase();
        
        res.json({ success: true, message: '更新成功' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.delete('/api/follow-ups/:id', (req, res) => {
    try {
        const checkResult = db.exec('SELECT * FROM follow_ups WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '跟进记录不存在' });
        }
        
        const customerId = checkResult[0].values[0][1];
        
        db.run('DELETE FROM follow_ups WHERE id = ?', [req.params.id]);
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run('UPDATE customers SET updated_at = ? WHERE id = ?', [now, customerId]);
        
        saveDatabase();
        
        res.json({ success: true, message: '删除成功' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/stats', (req, res) => {
    try {
        const today = new Date().toISOString().split('T')[0];
        
        const customersResult = db.exec('SELECT COUNT(*) as count FROM customers');
        const totalCustomers = customersResult.length > 0 ? customersResult[0].values[0][0] : 0;
        
        const todayFollowResult = db.exec(
            `SELECT COUNT(DISTINCT customer_id) as count FROM follow_ups WHERE next_follow_date = ?`,
            [today]
        );
        const todayFollowCount = todayFollowResult.length > 0 ? todayFollowResult[0].values[0][0] : 0;
        
        const weekLater = new Date();
        weekLater.setDate(weekLater.getDate() + 7);
        const weekLaterStr = weekLater.toISOString().split('T')[0];
        
        const weekFollowResult = db.exec(
            `SELECT COUNT(DISTINCT customer_id) as count FROM follow_ups 
             WHERE next_follow_date >= ? AND next_follow_date <= ?`,
            [today, weekLaterStr]
        );
        const weekFollowCount = weekFollowResult.length > 0 ? weekFollowResult[0].values[0][0] : 0;
        
        res.json({
            success: true,
            data: {
                totalCustomers,
                todayFollowCount,
                weekFollowCount
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/tags', (req, res) => {
    try {
        const category = req.query.category || '';
        let query = 'SELECT * FROM tags WHERE 1=1';
        let params = [];
        
        if (category) {
            query += ' AND category = ?';
            params.push(category);
        }
        
        query += ' ORDER BY sort_order ASC, id ASC';
        
        const result = db.exec(query, params);
        const tags = [];
        
        if (result.length > 0) {
            const columns = result[0].columns;
            result[0].values.forEach(row => {
                const tag = {};
                columns.forEach((col, index) => {
                    tag[col] = row[index];
                });
                tags.push(tag);
            });
        }
        
        res.json({ success: true, data: tags });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/api/tags', (req, res) => {
    try {
        const { name, category, color } = req.body;
        
        if (!name || !category) {
            return res.status(400).json({ success: false, message: '标签名称和分类不能为空' });
        }
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run(
            'INSERT INTO tags (name, category, color, created_at) VALUES (?, ?, ?, ?)',
            [name.trim(), category, color || '#4a6fa5', now]
        );
        
        saveDatabase();
        
        const result = db.exec('SELECT last_insert_rowid() as id');
        const id = result[0].values[0][0];
        
        res.status(201).json({
            success: true,
            data: { id, name: name.trim(), category, color: color || '#4a6fa5' }
        });
    } catch (error) {
        if (error.message.includes('UNIQUE constraint failed')) {
            res.status(400).json({ success: false, message: '标签名称已存在' });
        } else {
            res.status(500).json({ success: false, message: error.message });
        }
    }
});

app.get('/api/customers/:id/tags', (req, res) => {
    try {
        const result = db.exec(
            `SELECT t.* FROM tags t 
             JOIN customer_tags ct ON t.id = ct.tag_id 
             WHERE ct.customer_id = ?`,
            [req.params.id]
        );
        
        const tags = [];
        if (result.length > 0) {
            const columns = result[0].columns;
            result[0].values.forEach(row => {
                const tag = {};
                columns.forEach((col, index) => {
                    tag[col] = row[index];
                });
                tags.push(tag);
            });
        }
        
        res.json({ success: true, data: tags });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/api/customers/:id/tags', (req, res) => {
    try {
        const { tag_ids } = req.body;
        
        if (!tag_ids || !Array.isArray(tag_ids)) {
            return res.status(400).json({ success: false, message: '标签ID数组格式错误' });
        }
        
        const checkResult = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        db.run('DELETE FROM customer_tags WHERE customer_id = ?', [req.params.id]);
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        tag_ids.forEach(tagId => {
            if (tagId) {
                try {
                    db.run(
                        'INSERT INTO customer_tags (customer_id, tag_id, created_at) VALUES (?, ?, ?)',
                        [req.params.id, tagId, now]
                    );
                } catch (e) {
                    console.log('标签已存在，跳过:', tagId);
                }
            }
        });
        
        const updateNow = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run('UPDATE customers SET updated_at = ? WHERE id = ?', [updateNow, req.params.id]);
        
        saveDatabase();
        
        res.json({ success: true, message: '标签更新成功' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.put('/api/customers/:id/close', (req, res) => {
    try {
        const checkResult = db.exec('SELECT * FROM customers WHERE id = ?', [req.params.id]);
        if (checkResult.length === 0 || checkResult[0].values.length === 0) {
            return res.status(404).json({ success: false, message: '客户不存在' });
        }
        
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        db.run(
            'UPDATE customers SET is_closed = 1, closed_at = ?, updated_at = ? WHERE id = ?',
            [now, now, req.params.id]
        );
        
        saveDatabase();
        
        res.json({ success: true, message: '客户已标记为成交' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/dashboard/stats', (req, res) => {
    try {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();
        
        const monthStart = new Date(year, month, 1).toISOString().split('T')[0];
        const monthEnd = new Date(year, month + 1, 0).toISOString().split('T')[0];
        
        const newCustomersResult = db.exec(
            `SELECT COUNT(*) as count FROM customers 
             WHERE date(created_at) >= ? AND date(created_at) <= ?`,
            [monthStart, monthEnd]
        );
        const newCustomers = newCustomersResult.length > 0 ? newCustomersResult[0].values[0][0] : 0;
        
        const followUpsResult = db.exec(
            `SELECT COUNT(*) as count FROM follow_ups 
             WHERE date(follow_date) >= ? AND date(follow_date) <= ?`,
            [monthStart, monthEnd]
        );
        const followUpsCount = followUpsResult.length > 0 ? followUpsResult[0].values[0][0] : 0;
        
        const closedCustomersResult = db.exec(
            `SELECT COUNT(*) as count FROM customers 
             WHERE is_closed = 1 AND date(closed_at) >= ? AND date(closed_at) <= ?`,
            [monthStart, monthEnd]
        );
        const closedCustomers = closedCustomersResult.length > 0 ? closedCustomersResult[0].values[0][0] : 0;
        
        const totalNewCustomersResult = db.exec(
            `SELECT COUNT(*) as count FROM customers WHERE date(created_at) >= ?`,
            [monthStart]
        );
        const totalNewCustomers = totalNewCustomersResult.length > 0 ? totalNewCustomersResult[0].values[0][0] : 0;
        
        const conversionRate = totalNewCustomers > 0 
            ? Math.round((closedCustomers / totalNewCustomers) * 100) 
            : 0;
        
        const dailyData = [];
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        
        for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            
            const dailyNewResult = db.exec(
                `SELECT COUNT(*) as count FROM customers WHERE date(created_at) = ?`,
                [dateStr]
            );
            const dailyNew = dailyNewResult.length > 0 ? dailyNewResult[0].values[0][0] : 0;
            
            const dailyFollowResult = db.exec(
                `SELECT COUNT(*) as count FROM follow_ups WHERE date(follow_date) = ?`,
                [dateStr]
            );
            const dailyFollow = dailyFollowResult.length > 0 ? dailyFollowResult[0].values[0][0] : 0;
            
            dailyData.push({
                date: dateStr,
                day: day,
                new_customers: dailyNew,
                follow_ups: dailyFollow
            });
        }
        
        const insuranceStatsResult = db.exec(
            `SELECT t.name, t.color, COUNT(ct.customer_id) as count 
             FROM tags t 
             LEFT JOIN customer_tags ct ON t.id = ct.tag_id 
             WHERE t.category = 'insurance'
             GROUP BY t.id, t.name, t.color
             ORDER BY count DESC`
        );
        
        const insuranceStats = [];
        if (insuranceStatsResult.length > 0) {
            insuranceStatsResult[0].values.forEach(row => {
                insuranceStats.push({
                    name: row[0],
                    color: row[1],
                    count: row[2]
                });
            });
        }
        
        const intentStatsResult = db.exec(
            `SELECT t.name, t.color, COUNT(ct.customer_id) as count 
             FROM tags t 
             LEFT JOIN customer_tags ct ON t.id = ct.tag_id 
             WHERE t.category = 'intent'
             GROUP BY t.id, t.name, t.color
             ORDER BY count DESC`
        );
        
        const intentStats = [];
        if (intentStatsResult.length > 0) {
            intentStatsResult[0].values.forEach(row => {
                intentStats.push({
                    name: row[0],
                    color: row[1],
                    count: row[2]
                });
            });
        }
        
        res.json({
            success: true,
            data: {
                summary: {
                    new_customers: newCustomers,
                    follow_ups_count: followUpsCount,
                    closed_customers: closedCustomers,
                    conversion_rate: conversionRate
                },
                daily_data: dailyData,
                insurance_stats: insuranceStats,
                intent_stats: intentStats
            }
        });
    } catch (error) {
        console.error('统计错误:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function startServer() {
    await initDatabase();
    app.listen(PORT, () => {
        console.log(`服务器运行在 http://localhost:${PORT}`);
        console.log(`客户管理系统已启动`);
    });
}

startServer();
