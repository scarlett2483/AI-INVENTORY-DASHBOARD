# AI Inventory Dashboard

A full-stack inventory management app with an AI assistant.

## Project Structure

```
ai-inventory-dashboard/
├── frontend/     → Plain HTML/CSS/JS site (what users see in the browser)
├── backend/      → Node.js/Express API (the "brain" — talks to the database and to S3)
└── database/     → SQL file that creates your tables
```

## How the pieces fit together

- **Frontend** — a plain HTML/CSS/JS site (no build step needed). Shows the
  inventory table, lets you add/edit/delete items, shows recent activity,
  and has an AI chat box. Hosted for free as a static website in an S3 bucket.
- **Backend (Node/Express)** — one small server that receives requests from
  the frontend, reads/writes inventory data in the database, and calls the
  Anthropic API for the AI chat feature.
- **Database (PostgreSQL)** — runs directly on your EC2 server (not AWS RDS).
  Stores every inventory item AND a full history log of every change
  (added / edited / deleted).
- **AWS S3** — stores a transcript file (JSON) for every AI chat exchange.
  The backend reaches S3 using an **IAM Role** attached to the EC2 instance —
  there are no AWS access keys anywhere in the code.

Both the backend and the database run on the **same EC2 server** — this keeps
things simple and avoids needing AWS RDS.

## Running it on your own computer first (optional, but recommended)

You'll need PostgreSQL installed locally, or you can skip straight to
deploying on AWS — see `DEPLOYMENT_GUIDE.md`.

### 1. Database
Install PostgreSQL, create a database called `inventory_db`, then run the
contents of `database/schema.sql` against it.

### 2. Backend
```
cd backend
npm install
cp .env.example .env
# edit .env with your database details
npm start
```
Backend runs at http://localhost:5000

### 3. Frontend
Open `frontend/config.js` and set `API_URL` to `http://localhost:5000/api`,
then just open `frontend/index.html` in your browser (no build step).

## Deploying to AWS

See **DEPLOYMENT_GUIDE.md** for a full, click-by-click walkthrough written
for complete beginners. It uses only:
- **EC2** (one server, runs both the database and the backend)
- **S3** (two buckets: one for AI transcripts, one for hosting the frontend)
- **IAM Role** (so the backend can use S3 without any access keys)

It does **not** use RDS, DynamoDB, Elastic Beanstalk, or AWS access keys.
