require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'genbridge_local_dev_secret_change_in_production';
const HAS_PG = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return cb(null, true);
    }
    if (origin === `http://localhost:${PORT}` || origin === `http://127.0.0.1:${PORT}`) {
      return cb(null, true);
    }
    return cb(new Error('Not allowed by CORS'));
  }
}));

app.use(express.json({ limit: '5mb' })); // 5mb for base64 photos

// --- Utility: Convert snake_case to camelCase ---
function toCamelCase(str) {
  return str.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());
}

function convertToCamelCase(obj) {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof Date) return obj.toISOString();
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(item => convertToCamelCase(item));

  const converted = {};
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const camelKey = toCamelCase(key);
      converted[camelKey] = convertToCamelCase(obj[key]);
    }
  }
  return converted;
}

// --- Middleware: Auto-convert all JSON responses to camelCase ---
app.use((req, res, next) => {
  const originalJson = res.json;
  res.json = function (data) {
    return originalJson.call(this, convertToCamelCase(data));
  };
  next();
});

// --- Serve static frontend files on port 3000 (block backend/config files) ---
const BLOCKED_STATIC_PATHS = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/schema.sql',
  '/inject_mic.js',
  '/remove_emojis.js'
]);

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const cleanPath = decodeURIComponent(req.path).toLowerCase();
  const baseName = '/' + path.basename(cleanPath);
  if (
    cleanPath.includes('/.') ||
    BLOCKED_STATIC_PATHS.has(cleanPath) ||
    BLOCKED_STATIC_PATHS.has(baseName) ||
    cleanPath.endsWith('.md') ||
    cleanPath.endsWith('.sql')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(path.join(__dirname), {
  extensions: ['html'],
  dotfiles: 'ignore'
}));

// --- Database setup: PostgreSQL when DATABASE_URL is configured, local JSON store otherwise ---
let pool = null;
const DATA_DIR = path.join(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');

function createInitialLocalDb() {
  return {
    seq: { users: 0, tasks: 5, reviews: 0 },
    users: [],
    tasks: [
      { id: 1, title: 'Help with grocery shopping', description: 'Need help buying groceries from the nearby market. I have a list ready.', category: 'Shopping', location: 'Andheri West, Mumbai', lat: null, lng: null, pay: '₹200', preferred_date: null, preferred_time: null, urgent: false, status: 'open', posted_by_id: null, posted_by: 'Savita Sharma', accepted_by_id: null, accepted_by: null, accepted_by_photo: null, preferred_helper_id: null, preferred_helper_name: null, created_at: new Date(Date.now() - 3600000 * 5).toISOString() },
      { id: 2, title: 'Tech help – video call setup', description: 'Need someone to help me set up WhatsApp video calling on my new phone.', category: 'Tech Help', location: 'Bandra, Mumbai', lat: null, lng: null, pay: '₹150', preferred_date: null, preferred_time: null, urgent: true, status: 'open', posted_by_id: null, posted_by: 'Ramesh Mehta', accepted_by_id: null, accepted_by: null, accepted_by_photo: null, preferred_helper_id: null, preferred_helper_name: null, created_at: new Date(Date.now() - 3600000 * 4).toISOString() },
      { id: 3, title: 'Prescription pickup from pharmacy', description: 'Doctor prescribed medicines need to be picked up from pharmacy. Will provide address.', category: 'Errands', location: 'Dadar, Mumbai', lat: null, lng: null, pay: '₹100', preferred_date: null, preferred_time: null, urgent: true, status: 'open', posted_by_id: null, posted_by: 'Sunita Patel', accepted_by_id: null, accepted_by: null, accepted_by_photo: null, preferred_helper_id: null, preferred_helper_name: null, created_at: new Date(Date.now() - 3600000 * 3).toISOString() },
      { id: 4, title: 'Gardening assistance', description: 'Need help with watering plants and light gardening in the building compound.', category: 'Household', location: 'Powai, Mumbai', lat: null, lng: null, pay: '₹300', preferred_date: null, preferred_time: null, urgent: false, status: 'open', posted_by_id: null, posted_by: 'Govind Nair', accepted_by_id: null, accepted_by: null, accepted_by_photo: null, preferred_helper_id: null, preferred_helper_name: null, created_at: new Date(Date.now() - 3600000 * 2).toISOString() },
      { id: 5, title: 'Read newspaper aloud', description: 'My eyesight is weak. Need someone to read the newspaper to me for an hour.', category: 'Companionship', location: 'Mulund, Mumbai', lat: null, lng: null, pay: '₹120', preferred_date: null, preferred_time: null, urgent: false, status: 'open', posted_by_id: null, posted_by: 'Leela Rao', accepted_by_id: null, accepted_by: null, accepted_by_photo: null, preferred_helper_id: null, preferred_helper_name: null, created_at: new Date(Date.now() - 3600000).toISOString() }
    ],
    reviews: []
  };
}

function readLocalDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialLocalDb();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeLocalDb(db) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

async function initDatabase() {
  if (HAS_PG) {
    const isLocalDb = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: isLocalDb ? false : { rejectUnauthorized: false }
    });
    const schemaPath = path.join(__dirname, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const ddl = fs.readFileSync(schemaPath, 'utf8');
      await pool.query(ddl);
    }
    // Ensure new columns exist on older schemas
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS preferred_helper_id INT REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS preferred_helper_name TEXT;
    `);
    console.log('Connected to PostgreSQL database');
  } else {
    readLocalDb();
    console.log('DATABASE_URL not set – using local JSON database (.data/db.json)');
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password, govt_id, ...safeUser } = user;
  return safeUser;
}

function enrichTaskLocal(task, db) {
  const poster = task.posted_by_id ? db.users.find(u => Number(u.id) === Number(task.posted_by_id)) : null;
  return {
    ...task,
    posted_by_photo: poster ? poster.photo || null : null
  };
}

function enrichReviewLocal(review, db) {
  const reviewer = db.users.find(u => Number(u.id) === Number(review.reviewer_id));
  const reviewee = db.users.find(u => Number(u.id) === Number(review.reviewee_id));
  const task = db.tasks.find(t => Number(t.id) === Number(review.task_id));
  return {
    ...review,
    reviewer_name: reviewer ? reviewer.name : 'Unknown User',
    reviewer_photo: reviewer ? reviewer.photo || null : null,
    reviewee_name: reviewee ? reviewee.name : (task ? task.accepted_by || task.posted_by : 'Unknown User'),
    task_title: task ? task.title : 'Task'
  };
}

// --- Auth middleware ---
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ===== HEALTH CHECK =====
app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: HAS_PG ? 'postgres' : 'local', port: PORT });
});

// ===== AUTH ROUTES =====

// Sign up
app.post('/api/signup', async (req, res) => {
  try {
    const { name, email, phone, password, role, govt_id, idNumber, gender, photo } = req.body;
    const govtIdVal = govt_id || idNumber || null;
    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone ? phone.trim() : null;
    const hash = await bcrypt.hash(password, 10);

    if (HAS_PG) {
      if (normalizedPhone) {
        const dupPhone = await pool.query('SELECT id FROM users WHERE phone=$1', [normalizedPhone]);
        if (dupPhone.rows.length) return res.status(400).json({ error: 'Mobile number already registered' });
      }
      const r = await pool.query(
        'INSERT INTO users (name,email,phone,password,role,govt_id,gender,photo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,name,email,phone,role,gender,photo,created_at',
        [name.trim(), normalizedEmail, normalizedPhone, hash, role, govtIdVal, gender || 'other', photo || null]
      );
      const user = r.rows[0];
      const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
      return res.json({ user, token });
    }

    const db = readLocalDb();
    if (db.users.some(u => u.email.toLowerCase() === normalizedEmail)) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    if (normalizedPhone && db.users.some(u => u.phone === normalizedPhone)) {
      return res.status(400).json({ error: 'Mobile number already registered' });
    }
    const id = ++db.seq.users;
    const newUser = {
      id,
      name: name.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      password: hash,
      role,
      govt_id: govtIdVal,
      gender: gender || 'other',
      photo: photo || null,
      created_at: new Date().toISOString()
    };
    db.users.push(newUser);
    writeLocalDb(db);
    const token = jwt.sign({ id: newUser.id, role: newUser.role }, JWT_SECRET, { expiresIn: '30d' });
    return res.json({ user: sanitizeUser(newUser), token });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Email already registered' });
    console.error('Sign up error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Sign in (email & password)
app.post('/api/signin', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    const normalizedEmail = email.trim().toLowerCase();

    let user;
    if (HAS_PG) {
      const r = await pool.query('SELECT * FROM users WHERE LOWER(email)=$1', [normalizedEmail]);
      user = r.rows[0];
    } else {
      const db = readLocalDb();
      user = db.users.find(u => u.email.toLowerCase() === normalizedEmail);
    }

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ user: sanitizeUser(user), token });
  } catch (e) {
    console.error('Sign in error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Sign in (mobile & demo OTP)
app.post('/api/signin-phone', async (req, res) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ error: 'Mobile number and OTP are required' });
    if (String(otp).trim() !== '1234') return res.status(400).json({ error: 'Invalid OTP. Use 1234 for demo.' });

    let user;
    if (HAS_PG) {
      const r = await pool.query('SELECT * FROM users WHERE phone=$1', [phone.trim()]);
      user = r.rows[0];
    } else {
      const db = readLocalDb();
      user = db.users.find(u => u.phone === phone.trim());
    }

    if (!user) return res.status(404).json({ error: 'No account found for this mobile number.' });
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ user: sanitizeUser(user), token });
  } catch (e) {
    console.error('Sign in phone error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ===== TASK ROUTES =====

// Get all tasks (optionally filter by status)
app.get('/api/tasks', auth, async (req, res) => {
  try {
    const { status } = req.query;
    if (HAS_PG) {
      let q = `SELECT t.*, u.photo AS posted_by_photo
               FROM tasks t
               LEFT JOIN users u ON u.id = t.posted_by_id
               ORDER BY t.created_at DESC`;
      let params = [];
      if (status) {
        q = `SELECT t.*, u.photo AS posted_by_photo
             FROM tasks t
             LEFT JOIN users u ON u.id = t.posted_by_id
             WHERE t.status=$1
             ORDER BY t.created_at DESC`;
        params = [status];
      }
      const r = await pool.query(q, params);
      return res.json(r.rows);
    }

    const db = readLocalDb();
    let list = db.tasks;
    if (status) list = list.filter(t => t.status === status);
    list = [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    res.json(list.map(t => enrichTaskLocal(t, db)));
  } catch (e) {
    console.error('Get tasks error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get tasks posted by current user
app.get('/api/tasks/mine', auth, async (req, res) => {
  try {
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT t.*, u.photo AS posted_by_photo
         FROM tasks t
         LEFT JOIN users u ON u.id = t.posted_by_id
         WHERE t.posted_by_id=$1
         ORDER BY t.created_at DESC`,
        [req.user.id]
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const list = db.tasks
      .filter(t => Number(t.posted_by_id) === Number(req.user.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(t => enrichTaskLocal(t, db));
    res.json(list);
  } catch (e) {
    console.error('Get tasks/mine error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get tasks accepted by current user (helper's helps)
app.get('/api/tasks/accepted', auth, async (req, res) => {
  try {
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT t.*, u.photo AS posted_by_photo
         FROM tasks t
         LEFT JOIN users u ON u.id = t.posted_by_id
         WHERE t.accepted_by_id=$1
         ORDER BY t.created_at DESC`,
        [req.user.id]
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const list = db.tasks
      .filter(t => Number(t.accepted_by_id) === Number(req.user.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(t => enrichTaskLocal(t, db));
    res.json(list);
  } catch (e) {
    console.error('Get tasks/accepted error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Post a task
app.post('/api/tasks', auth, async (req, res) => {
  try {
    const {
      title, description, category, location, lat, lng, pay,
      preferred_date, date, preferred_time, time, urgent,
      preferred_helper_id, preferredHelperId, preferred_helper_name, preferredHelperName
    } = req.body;

    if (!title || !description || !category || !location || !pay) {
      return res.status(400).json({ error: 'Title, description, category, location, and pay are required' });
    }

    const prefDate = preferred_date || date || null;
    const prefTime = preferred_time || time || null;
    const parsedLat = lat !== undefined && lat !== null && lat !== '' ? Number(lat) : null;
    const parsedLng = lng !== undefined && lng !== null && lng !== '' ? Number(lng) : null;
    const prefHelperId = preferred_helper_id ?? preferredHelperId ?? null;
    const prefHelperName = preferred_helper_name ?? preferredHelperName ?? null;

    if (HAS_PG) {
      const user = await pool.query('SELECT name, photo FROM users WHERE id=$1', [req.user.id]);
      if (!user.rows[0]) return res.status(400).json({ error: 'User not found' });
      const validHelperId = prefHelperId && /^\d+$/.test(String(prefHelperId)) ? Number(prefHelperId) : null;
      const r = await pool.query(
        `INSERT INTO tasks
         (title,description,category,location,lat,lng,pay,preferred_date,preferred_time,urgent,posted_by_id,posted_by,preferred_helper_id,preferred_helper_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [title.trim(), description.trim(), category, location.trim(), parsedLat, parsedLng, pay.trim(), prefDate, prefTime, Boolean(urgent), req.user.id, user.rows[0].name, validHelperId, prefHelperName]
      );
      return res.json({ ...r.rows[0], posted_by_photo: user.rows[0].photo || null });
    }

    const db = readLocalDb();
    const user = db.users.find(u => Number(u.id) === Number(req.user.id));
    if (!user) return res.status(400).json({ error: 'User not found' });

    const newTask = {
      id: ++db.seq.tasks,
      title: title.trim(),
      description: description.trim(),
      category,
      location: location.trim(),
      lat: parsedLat,
      lng: parsedLng,
      pay: pay.trim(),
      preferred_date: prefDate,
      preferred_time: prefTime,
      urgent: Boolean(urgent),
      status: 'open',
      posted_by_id: user.id,
      posted_by: user.name,
      accepted_by_id: null,
      accepted_by: null,
      accepted_by_photo: null,
      preferred_helper_id: prefHelperId,
      preferred_helper_name: prefHelperName,
      created_at: new Date().toISOString()
    };
    db.tasks.unshift(newTask);
    writeLocalDb(db);
    res.json(enrichTaskLocal(newTask, db));
  } catch (e) {
    console.error('Post task error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Update task status (accept / complete / cancel)
app.patch('/api/tasks/:id/status', auth, async (req, res) => {
  try {
    const { status } = req.body;
    const taskId = Number(req.params.id);
    if (!status || !['open', 'accepted', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    if (HAS_PG) {
      const existing = await pool.query('SELECT * FROM tasks WHERE id=$1', [taskId]);
      if (existing.rows.length === 0) return res.status(404).json({ error: 'Task not found' });
      const task = existing.rows[0];

      if (status === 'accepted') {
        if (task.status !== 'open') return res.status(400).json({ error: 'Task is no longer open' });
        if (Number(task.posted_by_id) === Number(req.user.id)) {
          return res.status(400).json({ error: 'You cannot accept your own task' });
        }
        const user = await pool.query('SELECT name, photo, role FROM users WHERE id=$1', [req.user.id]);
        if (!user.rows[0]) return res.status(404).json({ error: 'User not found' });
        if (user.rows[0].role !== 'helper') return res.status(403).json({ error: 'Only helpers can accept tasks' });
        const r = await pool.query(
          'UPDATE tasks SET status=$1,accepted_by_id=$2,accepted_by=$3,accepted_by_photo=$4 WHERE id=$5 RETURNING *',
          [status, req.user.id, user.rows[0].name, user.rows[0].photo, taskId]
        );
        return res.json(r.rows[0]);
      }

      if (status === 'completed' || status === 'cancelled') {
        if (Number(task.posted_by_id) !== Number(req.user.id) && Number(task.accepted_by_id) !== Number(req.user.id)) {
          return res.status(403).json({ error: 'Not authorized to update this task' });
        }
      }
      const r = await pool.query('UPDATE tasks SET status=$1 WHERE id=$2 RETURNING *', [status, taskId]);
      return res.json(r.rows[0]);
    }

    const db = readLocalDb();
    const idx = db.tasks.findIndex(t => Number(t.id) === taskId);
    if (idx === -1) return res.status(404).json({ error: 'Task not found' });
    const task = db.tasks[idx];

    if (status === 'accepted') {
      if (task.status !== 'open') return res.status(400).json({ error: 'Task is no longer open' });
      if (Number(task.posted_by_id) === Number(req.user.id)) {
        return res.status(400).json({ error: 'You cannot accept your own task' });
      }
      const user = db.users.find(u => Number(u.id) === Number(req.user.id));
      if (!user) return res.status(404).json({ error: 'User not found' });
      if (user.role !== 'helper') return res.status(403).json({ error: 'Only helpers can accept tasks' });
      task.status = 'accepted';
      task.accepted_by_id = user.id;
      task.accepted_by = user.name;
      task.accepted_by_photo = user.photo || null;
    } else {
      if (status === 'completed' || status === 'cancelled') {
        if (Number(task.posted_by_id) !== Number(req.user.id) && Number(task.accepted_by_id) !== Number(req.user.id)) {
          return res.status(403).json({ error: 'Not authorized to update this task' });
        }
      }
      task.status = status;
    }
    writeLocalDb(db);
    res.json(enrichTaskLocal(task, db));
  } catch (e) {
    console.error('Update task status error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete a task (seeker who posted it)
app.delete('/api/tasks/:id', auth, async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    if (HAS_PG) {
      const existing = await pool.query('SELECT posted_by_id FROM tasks WHERE id=$1', [taskId]);
      if (existing.rows.length === 0) return res.status(404).json({ error: 'Task not found' });
      if (Number(existing.rows[0].posted_by_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Only the task owner can delete this task' });
      }
      await pool.query('DELETE FROM tasks WHERE id=$1', [taskId]);
      return res.json({ deleted: true, id: taskId });
    }

    const db = readLocalDb();
    const idx = db.tasks.findIndex(t => Number(t.id) === taskId);
    if (idx === -1) return res.status(404).json({ error: 'Task not found' });
    if (Number(db.tasks[idx].posted_by_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Only the task owner can delete this task' });
    }
    db.tasks.splice(idx, 1);
    db.reviews = db.reviews.filter(r => Number(r.task_id) !== taskId);
    writeLocalDb(db);
    res.json({ deleted: true, id: taskId });
  } catch (e) {
    console.error('Delete task error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ===== REVIEW ROUTES =====

// Get all reviews
app.get('/api/reviews', async (req, res) => {
  try {
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT r.id, r.task_id, r.reviewer_id, r.reviewee_id, r.rating, r.comment, r.created_at,
                u1.name AS reviewer_name, u1.photo AS reviewer_photo,
                u2.name AS reviewee_name,
                t.title AS task_title
         FROM reviews r
         JOIN users u1 ON u1.id = r.reviewer_id
         LEFT JOIN users u2 ON u2.id = r.reviewee_id
         LEFT JOIN tasks t ON t.id = r.task_id
         ORDER BY r.created_at DESC`
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const list = [...db.reviews]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(r => enrichReviewLocal(r, db));
    res.json(list);
  } catch (e) {
    console.error('Get all reviews error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get reviews received by a user
app.get('/api/reviews/user/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT r.id, r.task_id, r.reviewer_id, r.reviewee_id, r.rating, r.comment, r.created_at,
                u1.name AS reviewer_name, u1.photo AS reviewer_photo,
                u2.name AS reviewee_name,
                t.title AS task_title
         FROM reviews r
         JOIN users u1 ON u1.id = r.reviewer_id
         LEFT JOIN users u2 ON u2.id = r.reviewee_id
         LEFT JOIN tasks t ON t.id = r.task_id
         WHERE r.reviewee_id=$1
         ORDER BY r.created_at DESC`,
        [userId]
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const list = db.reviews
      .filter(r => Number(r.reviewee_id) === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(r => enrichReviewLocal(r, db));
    res.json(list);
  } catch (e) {
    console.error('Get reviews error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get reviews given by a user
app.get('/api/reviews/by/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT r.id, r.task_id, r.reviewer_id, r.reviewee_id, r.rating, r.comment, r.created_at,
                u1.name AS reviewer_name, u1.photo AS reviewer_photo,
                u2.name AS reviewee_name,
                t.title AS task_title
         FROM reviews r
         JOIN users u1 ON u1.id = r.reviewer_id
         LEFT JOIN users u2 ON u2.id = r.reviewee_id
         LEFT JOIN tasks t ON t.id = r.task_id
         WHERE r.reviewer_id=$1
         ORDER BY r.created_at DESC`,
        [userId]
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const list = db.reviews
      .filter(r => Number(r.reviewer_id) === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map(r => enrichReviewLocal(r, db));
    res.json(list);
  } catch (e) {
    console.error('Get reviews/by error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get average rating for a user
app.get('/api/reviews/avg/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (HAS_PG) {
      const r = await pool.query('SELECT AVG(rating)::NUMERIC(3,1) as avg, COUNT(*) as count FROM reviews WHERE reviewee_id=$1', [userId]);
      return res.json(r.rows[0] || { avg: null, count: 0 });
    }

    const db = readLocalDb();
    const revs = db.reviews.filter(r => Number(r.reviewee_id) === userId);
    if (!revs.length) return res.json({ avg: null, count: 0 });
    const avg = (revs.reduce((sum, r) => sum + Number(r.rating), 0) / revs.length).toFixed(1);
    res.json({ avg, count: revs.length });
  } catch (e) {
    console.error('Get reviews/avg error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Post a review
app.post('/api/reviews', auth, async (req, res) => {
  try {
    const taskId = Number(req.body.task_id ?? req.body.taskId);
    const revieweeId = Number(req.body.reviewee_id ?? req.body.revieweeId);
    const rating = Number(req.body.rating);
    const comment = (req.body.comment || '').trim();

    if (!taskId || !revieweeId || !rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Invalid review data' });
    }

    if (HAS_PG) {
      const exists = await pool.query('SELECT id FROM reviews WHERE task_id=$1 AND reviewer_id=$2', [taskId, req.user.id]);
      if (exists.rows.length) return res.status(400).json({ error: 'Already reviewed' });
      const r = await pool.query(
        'INSERT INTO reviews (task_id,reviewer_id,reviewee_id,rating,comment) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [taskId, req.user.id, revieweeId, rating, comment]
      );
      return res.json(r.rows[0]);
    }

    const db = readLocalDb();
    if (db.reviews.some(r => Number(r.task_id) === taskId && Number(r.reviewer_id) === Number(req.user.id))) {
      return res.status(400).json({ error: 'Already reviewed' });
    }
    const newReview = {
      id: ++db.seq.reviews,
      task_id: taskId,
      reviewer_id: req.user.id,
      reviewee_id: revieweeId,
      rating,
      comment,
      created_at: new Date().toISOString()
    };
    db.reviews.unshift(newReview);
    writeLocalDb(db);
    res.json(enrichReviewLocal(newReview, db));
  } catch (e) {
    console.error('Post review error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ===== USER ROUTES =====

// Get current authenticated user
app.get('/api/users/me', auth, async (req, res) => {
  try {
    if (HAS_PG) {
      const r = await pool.query('SELECT id,name,email,phone,role,gender,photo,created_at FROM users WHERE id=$1', [req.user.id]);
      if (r.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      return res.json(r.rows[0]);
    }

    const db = readLocalDb();
    const user = db.users.find(u => Number(u.id) === Number(req.user.id));
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(sanitizeUser(user));
  } catch (e) {
    console.error('Get user/me error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get registered helpers (with average rating)
app.get('/api/users/helpers', auth, async (req, res) => {
  try {
    if (HAS_PG) {
      const r = await pool.query(
        `SELECT u.id, u.name, u.role, u.gender, u.photo, u.created_at,
                ROUND(AVG(rev.rating)::numeric, 1) AS avg_rating,
                COUNT(rev.id)::int AS review_count
         FROM users u
         LEFT JOIN reviews rev ON rev.reviewee_id = u.id
         WHERE u.role='helper'
         GROUP BY u.id
         ORDER BY avg_rating DESC NULLS LAST, u.created_at DESC`
      );
      return res.json(r.rows);
    }

    const db = readLocalDb();
    const helpers = db.users
      .filter(u => u.role === 'helper')
      .map(u => {
        const revs = db.reviews.filter(r => Number(r.reviewee_id) === Number(u.id));
        const avg_rating = revs.length
          ? (revs.reduce((s, r) => s + Number(r.rating), 0) / revs.length).toFixed(1)
          : null;
        return {
          id: u.id,
          name: u.name,
          role: u.role,
          gender: u.gender,
          photo: u.photo || null,
          created_at: u.created_at,
          avg_rating,
          review_count: revs.length
        };
      });
    res.json(helpers);
  } catch (e) {
    console.error('Get helpers error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get user by ID
app.get('/api/users/:id', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (HAS_PG) {
      const r = await pool.query('SELECT id,name,email,role,gender,photo,created_at FROM users WHERE id=$1', [userId]);
      if (r.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      return res.json(r.rows[0]);
    }

    const db = readLocalDb();
    const user = db.users.find(u => Number(u.id) === userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(sanitizeUser(user));
  } catch (e) {
    console.error('Get user/:id error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ===== TRACK ROUTE =====
app.get('/api/track/:taskId/location', auth, async (req, res) => {
  try {
    const taskId = Number(req.params.taskId);
    let task;
    if (HAS_PG) {
      const r = await pool.query('SELECT * FROM tasks WHERE id=$1', [taskId]);
      task = r.rows[0];
    } else {
      const db = readLocalDb();
      task = db.tasks.find(t => Number(t.id) === taskId);
    }
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({
      task_id: task.id,
      title: task.title,
      location: task.location,
      lat: task.lat || 19.1357,
      lng: task.lng || 72.8264,
      helper_id: task.accepted_by_id,
      helper_name: task.accepted_by || 'Assigned Helper',
      status: task.status === 'accepted' ? 'en_route' : task.status,
      updated_at: new Date().toISOString()
    });
  } catch (e) {
    console.error('Track error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Global error handler for unhandled exceptions
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

let httpServer = null;

async function shutdown(signal) {
  console.log(`${signal} received, shutting down gracefully...`);
  if (httpServer) {
    await new Promise(resolve => httpServer.close(resolve));
  }
  if (pool) {
    await pool.end().catch(() => {});
  }
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

initDatabase()
  .then(() => {
    httpServer = app.listen(PORT, () => {
      console.log(`GenBridge running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
