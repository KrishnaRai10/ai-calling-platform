# Call Force AI — Super-Admin Operations Console

Multi-tenant AI calling platform administration panel built with **Laravel 12** (`backend/`) and **Next.js 16** (`frontend/`).

---

## Quick Setup (Under 10 Commands)

> **Prerequisites:** PHP 8.2+, Composer, Node.js 20+, pnpm, and MySQL (running with a `ai_call` database).

```powershell
# 1. Install backend dependencies & configure environment
cd backend
composer install
cp .env.example .env
php artisan key:generate

# 2. Run database migrations & seed demo data (53 orgs, 220 agents, 22k call logs, 8 campaigns)
php artisan migrate --seed

# 3. Start Laravel API + queue worker (in separate terminals, or use `composer dev`)
php artisan serve --port=8000
php artisan queue:listen --tries=1 --timeout=0

# 4. Install & start the Next.js frontend
cd ../frontend
pnpm install
pnpm dev
