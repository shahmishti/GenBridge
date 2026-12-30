# GenBridge

GenBridge is a web platform connecting senior citizens with verified helpers for daily tasks, errands, tech support, and companionship.

## Features
- **Authentication & Verification**: Email/password and mobile OTP login, role selection (`seeker` / `helper`), and camera/photo verification.
- **Task Management**: Post tasks with GPS location, urgency, and payment; browse nearby tasks; accept, track, complete, and delete tasks.
- **Reviews & Ratings**: Bidirectional reviews and ratings after task completion.
- **Multilingual & Theme Support**: English, Hindi, and Marathi UI translations plus light/dark mode.

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   Copy `.env.example` to `.env` and fill in your values:
   ```env
   DATABASE_URL=
   JWT_SECRET=replace_with_a_long_random_secret_string
   PORT=3000
   ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
   ```
   - When `DATABASE_URL` is set, GenBridge connects to PostgreSQL and applies `schema.sql` automatically on startup.
   - When `DATABASE_URL` is empty, GenBridge uses a local JSON data store (`.data/db.json`) so you can run locally right away.

3. **Start the server**
   ```bash
   npm start
   ```
   Open `http://localhost:3000`.

## Deployment Checklist
- Provision a PostgreSQL database (e.g., Neon, Supabase, Render PostgreSQL, or Railway) and set `DATABASE_URL`.
- Set a strong random `JWT_SECRET` in your hosting environment.
- Set `ALLOWED_ORIGINS` to your deployed domain (e.g. `https://genbridge.onrender.com`), or leave empty to allow same-origin requests.
- Use `npm start` (`node server.js`) as the start command and `/api/health` as the health check endpoint.
