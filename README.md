<div align="center">
  <img src="genbridge-logo.png" alt="GenBridge Logo" width="160" />

  <h1>GenBridge</h1>
  <p><strong>Connecting Seniors with Caring Helpers</strong></p>
  <p>
    A safe, multilingual, full-stack community platform where senior citizens can post daily tasks and verified helpers nearby can accept, track, and complete them.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D18.0.0-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js >= 18" />
    <img src="https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
    <img src="https://img.shields.io/badge/PostgreSQL-Ready-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Port-3000-2F80ED?style=for-the-badge" alt="Port 3000" />
    <img src="https://img.shields.io/badge/Languages-EN%20%7C%20%E0%A4%B9%E0%A4%BF%20%7C%20%E0%A4%AE-27AE60?style=for-the-badge" alt="Languages" />
  </p>

  <p>
    <a href="#-features">Features</a> •
    <a href="#-architecture">Architecture</a> •
    <a href="#-quick-start">Quick Start</a> •
    <a href="#-pages--user-flows">Pages & Flows</a> •
    <a href="#-api-reference">API Reference</a> •
    <a href="#-deployment-checklist">Deployment</a>
  </p>
</div>

---

## ✨ Features

| Area | What It Does |
| :--- | :--- |
| **🔐 Auth & Verification** | Email/password sign-in, mobile + demo OTP login, role selection (`seeker` / `helper`), govt. ID field, and live camera/upload photo verification. |
| **📋 Task Lifecycle** | Post tasks with category, urgency flag, GPS coordinates, and payment; browse/filter/sort open tasks within distance; accept, track, complete, or delete tasks. |
| **🎙️ Voice & GPS Assist** | Built-in Web Speech dictation (`en-IN`, `hi-IN`, `mr-IN`) and one-click GPS reverse geocoding when posting tasks. |
| **📍 Live Tracker** | Interactive canvas map tracker (`track.html`) with live ETA, speed, journey timeline, SOS alert modal, and task data hydration via `/api/track/:taskId/location`. |
| **⭐ Reviews & Ratings** | Bidirectional 5-star reviews and comments after task completion, with rating distribution bars and average score badges. |
| **🌐 Multilingual & Theme** | Instant switching across **English**, **हिंदी (Hindi)**, and **मराठी (Marathi)** plus persistent **Light / Dark mode**. |

---

## 🧭 Architecture

```mermaid
flowchart LR
    U["Browser UI<br/>(HTML / CSS / app.js)"] -->|"REST + JWT (/api/*)"| S["Express Server<br/>(server.js :3000)"]
    S -->|"Serves static assets"| U
    S -->|"When DATABASE_URL is set"| PG[("PostgreSQL<br/>(schema.sql)")]
    S -->|"Fallback when DATABASE_URL is empty"| JSON[("Local JSON Store<br/>(.data/db.json)")]
```

> [!NOTE]
> When `DATABASE_URL` is configured, GenBridge connects to PostgreSQL and automatically ensures the `users`, `tasks`, and `reviews` tables/columns exist. When `DATABASE_URL` is omitted locally, `server.js` falls back to `.data/db.json` with seeded sample open tasks so you can test immediately.

---

## 🚀 Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/shahmishti/GenBridge.git
cd GenBridge
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env`:

```env
DATABASE_URL=
JWT_SECRET=replace_with_a_long_random_secret_string
PORT=3000
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

> [!TIP]
> For local testing without PostgreSQL, leave `DATABASE_URL=` blank and just run `npm start`. To use Mobile & OTP sign-in in demo mode, enter **`1234`** as the OTP.

### 3. Run the Server

```bash
# Production
npm start

# Development (with nodemon)
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

## 🖥️ Pages & User Flows

<details>
<summary><strong>Click to explore all 7 frontend pages</strong></summary>

| Page | Role | Purpose |
| :--- | :--- | :--- |
| `index.html` | Public | Sign in (email or mobile OTP) and create account with role, gender, Govt. ID, and webcam/uploaded verification photo. |
| `dashboard.html` | Seeker / Helper | Personalized greeting, task stats, quick actions, helper selector & distance radius filter (for seekers), and recent tasks. |
| `post-task.html` | Seeker | Create tasks with category chips, voice dictation, GPS location attachment, preferred date/time, urgency toggle, and live preview. |
| `tasks-nearby.html` | Helper | Search, filter by category/status/urgency/10 km GPS radius, sort by newest/urgent/pay, and accept open tasks. |
| `my-tasks.html` | Seeker / Helper | Manage posted tasks or accepted helps, track in-progress helpers, mark tasks complete, delete open tasks, and leave reviews. |
| `reviews.html` | Seeker / Helper | View received, given, and community reviews with star breakdown bars and a modal to review completed tasks. |
| `track.html` | Seeker / Helper | Simulated live route map, journey timeline, helper contact actions, emergency SOS modal, and integration snippet viewer. |

</details>

---

## 🔌 API Reference

<details>
<summary><strong>Click to expand all backend endpoints (served at <code>/api/*</code>)</strong></summary>

All JSON responses are automatically converted from `snake_case` to `camelCase` by `server.js`. Protected routes require `Authorization: Bearer <token>`.

### Health & Auth
| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | No | Server health, active DB mode (`postgres` or `local`), and port. |
| `POST` | `/api/signup` | No | Register a `seeker` or `helper` and receive `{ user, token }`. |
| `POST` | `/api/signin` | No | Authenticate with email & password. |
| `POST` | `/api/signin-phone` | No | Authenticate with registered phone & demo OTP (`1234`). |

### Users
| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/users/me` | Yes | Fetch current authenticated user profile. |
| `GET` | `/api/users/helpers` | Yes | List registered helpers with average ratings and review counts. |
| `GET` | `/api/users/:id` | No | Fetch public user profile by ID. |

### Tasks & Tracking
| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/tasks` | Yes | List all tasks (optional `?status=open`). |
| `GET` | `/api/tasks/mine` | Yes | List tasks posted by the logged-in seeker. |
| `GET` | `/api/tasks/accepted` | Yes | List tasks accepted by the logged-in helper. |
| `POST` | `/api/tasks` | Yes | Create a new task with optional `lat`, `lng`, `urgent`, and preferred schedule/helper. |
| `PATCH` | `/api/tasks/:id/status` | Yes | Transition task status (`open`, `accepted`, `completed`, `cancelled`). |
| `DELETE` | `/api/tasks/:id` | Yes | Delete a task (task owner only). |
| `GET` | `/api/track/:taskId/location` | Yes | Fetch task tracking metadata and assigned helper info. |

### Reviews
| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/reviews` | No | List all community reviews. |
| `GET` | `/api/reviews/user/:userId` | No | List reviews received by a user. |
| `GET` | `/api/reviews/by/:userId` | No | List reviews written by a user. |
| `GET` | `/api/reviews/avg/:userId` | No | Get `{ avg, count }` rating summary for a user. |
| `POST` | `/api/reviews` | Yes | Submit a 1–5 star review for a completed task (one per reviewer/task). |

</details>

---

## 🗄️ Database Schema & Project Structure

<details>
<summary><strong>Click to inspect PostgreSQL tables and directory layout</strong></summary>

### Tables (`schema.sql`)
- **`users`**: `id`, `name`, `email` (unique), `phone`, `password` (bcrypt hash), `role` (`seeker` | `helper`), `govt_id`, `gender` (`male` | `female` | `other`), `photo`, `created_at`
- **`tasks`**: `id`, `title`, `description`, `category`, `location`, `lat`, `lng`, `pay`, `preferred_date`, `preferred_time`, `urgent`, `status`, `posted_by_id`, `posted_by`, `accepted_by_id`, `accepted_by`, `accepted_by_photo`, `preferred_helper_id`, `preferred_helper_name`, `created_at`
- **`reviews`**: `id`, `task_id`, `reviewer_id`, `reviewee_id`, `rating` (1–5), `comment`, `created_at` (`UNIQUE(task_id, reviewer_id)`)

### Project Files
```text
GenBridge/
├── server.js               # Express server, static asset guard, PG + JSON fallback
├── schema.sql              # PostgreSQL DDL for users, tasks, and reviews
├── app.js                  # Shared API client, Auth/JWT, i18n, and navbar
├── styles.css / theme.css  # Core styles and light/dark theme tokens
├── genbridge-logo.png      # Brand logo and favicon
├── index.html              # Sign in & sign up with photo verification
├── dashboard.html          # Role-based dashboard
├── post-task.html          # Voice & GPS-enabled task creation
├── tasks-nearby.html       # Filterable task board for helpers
├── my-tasks.html           # Task status, completion, deletion & review triggers
├── reviews.html            # Ratings & community reviews
├── track.html              # Live helper tracker UI
├── .env.example            # Environment variable template
└── package.json            # Dependencies & scripts
```

</details>

---

## ☁️ Deployment Checklist

Use this interactive checklist before deploying to **Render**, **Railway**, or any Node.js host:

- [ ] Provision a PostgreSQL instance (e.g., Neon, Supabase, Render PostgreSQL, or Railway) and set `DATABASE_URL`.
- [ ] Generate and set a strong random `JWT_SECRET` in your host's environment variables.
- [ ] Set `ALLOWED_ORIGINS` to your deployed origin (e.g., `https://genbridge.onrender.com`).
- [ ] Set **Build Command** to `npm install` and **Start Command** to `npm start`.
- [ ] Configure the platform health check path to `/api/health`.
- [x] Static access to backend/config files (`server.js`, `.env`, `package.json`, `schema.sql`) is blocked by `server.js`.
- [x] App runs on `process.env.PORT` (defaulting to `3000` locally) with graceful `SIGTERM` shutdown.
