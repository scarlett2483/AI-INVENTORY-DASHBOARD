# How to Put Your App on AWS — Step by Step (Beginner Friendly)

This guide assumes you have **never used AWS before**. Go slowly, follow every
step in order, and don't skip anything. It will take about **1.5–2 hours**
the first time.

**What we're using:** just two AWS services — **EC2** (a computer in the
cloud, running both your database and your backend) and **S3** (file
storage, used two ways: private transcript storage, and public website
hosting).

**What we're deliberately NOT using:**
- ❌ **RDS** — instead, PostgreSQL runs directly on your EC2 server
- ❌ **DynamoDB** — not needed for this app
- ❌ **Elastic Beanstalk** — we run the server ourselves, so you can see
  and understand every piece
- ❌ **AWS access keys** — instead, we attach an "IAM Role" to your EC2
  server, which is a safer way to give it permission to use S3

**Note:** AWS changes its buttons and menus sometimes. If something is
named slightly differently than what's written here, look for the closest
match — the overall idea stays the same.

---

## What You'll Need Before Starting

- A credit/debit card (AWS asks for one to make an account, even for
  free-tier usage)
- An email address
- The code files I gave you (the `ai-inventory-dashboard` folder)
- A free account with [Anthropic](https://console.anthropic.com) to get an
  API key for the AI chat feature

---

## PART 1: Create Your AWS Account

1. Go to https://aws.amazon.com
2. Click the orange **"Create an AWS Account"** button (top right)
3. Enter your email, choose a password, and pick an account name
4. Fill in your contact and payment information (a card is required, but
   many services are free for the first 12 months under the "Free Tier")
5. Choose the **Basic Support Plan (Free)**
6. Once you're in, you'll land on the **AWS Management Console** — this is
   your control room for everything

---

## PART 2: Create an IAM Role (So Your Server Can Use S3 — No Keys Needed)

Normally people paste "access keys" into their code so it can talk to AWS.
That's risky — if the code ever leaks, so do the keys. Instead, we're going
to attach a "Role" directly to your server. AWS then hands your server
temporary, auto-refreshing permission with **nothing written in the code**.
We do this step first so the role already exists when we launch the server.

1. In the AWS Console search bar at the top, type **"IAM"** and click it
2. In the left sidebar, click **"Roles"** → **"Create role"**
3. **Trusted entity type:** AWS service
4. **Use case:** EC2 → click **Next**
5. In the permissions search box, type **"AmazonS3FullAccess"** and check
   its box
   *(For a real production app you'd restrict this to just your bucket,
   but this is fine to get started.)*
6. Click **Next**
7. **Role name:** `inventory-app-role`
8. Click **"Create role"**

---

## PART 3: Create Your S3 Bucket (for AI Chat Transcripts)

1. In the AWS Console search bar, type **"S3"** and click it
2. Click **"Create bucket"**
3. **Bucket name:** something unique like `my-inventory-transcripts-2026`
   (bucket names must be globally unique across all of AWS, so add random
   numbers if needed)
4. **AWS Region:** pick one close to you (e.g., `us-east-1` or
   `ap-south-1`) — **remember this region**, you'll use it everywhere else
   in this guide
5. Leave **"Block all public access"** turned ON (checked) — transcripts
   should stay private
6. Scroll down and click **"Create bucket"**
7. Write down your **bucket name** and **region** — you'll need both.

---

## PART 4: Launch Your Server (AWS EC2)

This one server will run **both** your PostgreSQL database **and** your
Node.js backend, 24/7.

### Step 1: Launch the instance
1. In the AWS Console search bar, type **"EC2"** and click it
2. Click the orange **"Launch instance"** button
3. **Name:** `inventory-server`
4. **Application and OS Images:** choose **Ubuntu** (Ubuntu Server 22.04
   LTS)
5. **Instance type:** `t2.micro` (free tier eligible)
6. **Key pair:** click **"Create new key pair"**
   - Name it `inventory-key`
   - Type: RSA, Format: `.pem`
   - Click **Create key pair** — a file will download. **Keep this file
     safe, you cannot re-download it.**
7. **Network settings:** click **"Edit"**
   - Check **"Allow SSH traffic from"** → My IP
   - Check **"Allow HTTP traffic from the internet"**
   - Click **"Add security group rule"** → Type: **Custom TCP**, Port
     range: **5000**, Source: **Anywhere (0.0.0.0/0)** (this is the port
     our backend runs on)
8. Scroll down to **"Advanced details"** → find **"IAM instance profile"**
   → select `inventory-app-role` (the role you made in Part 2) — this is
   what lets your server use S3 with no access keys
9. Click the orange **"Launch instance"** button
10. Wait about a minute, then click on your instance and copy its **Public
    IPv4 address** — save this, it's your server's address. Everywhere
    below this guide says `YOUR_PUBLIC_IP`, use this.

### Step 2: Connect to your server
1. On the EC2 page, select your instance → click **"Connect"** → tab **"SSH
   client"**
2. Follow the on-screen command, roughly:
   ```
   chmod 400 inventory-key.pem
   ssh -i "inventory-key.pem" ubuntu@YOUR_PUBLIC_IP
   ```
   Run this in Terminal (Mac/Linux) or PowerShell/WSL (Windows), from the
   folder where you downloaded the `.pem` file.
3. Type `yes` if asked to confirm connection.

You'll now see a prompt like `ubuntu@ip-xxx:~$` — you're inside your cloud
server!

---

## PART 5: Install Everything on the Server

Run these commands one at a time, in the SSH terminal.

### Step 1: Update the system and install Node.js
```
sudo apt update
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
node -v
```
You should see a version number like `v20.x.x` printed — Node is installed!

### Step 2: Install PostgreSQL (this is your database — no RDS needed)
```
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable postgresql
sudo systemctl start postgresql
```

### Step 3: Create your database and a database user
Still in the SSH terminal:
```
sudo -u postgres psql
```
This opens the PostgreSQL prompt (it looks like `postgres=#`). Type each
line below, pressing Enter after each one — **replace the password** with
your own strong password and remember it:
```sql
CREATE DATABASE inventory_db;
CREATE USER inventory_app WITH PASSWORD 'your-strong-password-here';
GRANT ALL PRIVILEGES ON DATABASE inventory_db TO inventory_app;
\c inventory_db
GRANT ALL ON SCHEMA public TO inventory_app;
\q
```
The `\q` exits back to the normal terminal.

---

## PART 6: Load the Database Tables

Now we need to run the `schema.sql` file against your new database so the
`products` and `history` tables exist.

### Step 1: Upload the schema file to your server
On **your own computer** (open a **new** terminal window — don't close the
SSH one), navigate to your project folder and run:
```
scp -i "inventory-key.pem" database/schema.sql ubuntu@YOUR_PUBLIC_IP:/home/ubuntu/
```

### Step 2: Run it
Back in your **SSH terminal** (connected to the server):
```
psql -U inventory_app -d inventory_db -h localhost -f schema.sql
```
Enter the password you created in Part 5 Step 3 when prompted. You should
see several `CREATE TABLE` and `INSERT` messages — your tables now exist,
with a few sample products already in them!

---

## PART 7: Upload and Run the Backend

### Step 1: Upload your backend code
On **your own computer**, in the terminal, from your project folder:
```
scp -i "inventory-key.pem" -r backend ubuntu@YOUR_PUBLIC_IP:/home/ubuntu/
```
This copies the whole `backend` folder onto your server.

### Step 2: Configure it
Back in your **SSH terminal**:
```
cd backend
npm install
cp .env.example .env
nano .env
```
This opens a text editor. Fill in your real values (replace the
placeholders) — note there is **no AWS access key or secret key** to fill
in, only the region and bucket name:
```
PORT=5000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=inventory_db
DB_USER=inventory_app
DB_PASSWORD=your-strong-password-here
AWS_REGION=us-east-1
S3_BUCKET_NAME=your-bucket-name-from-part-3
ANTHROPIC_API_KEY=your-anthropic-api-key
```
Press `Ctrl+X`, then `Y`, then `Enter` to save.

### Step 3: Start the server so it keeps running forever
```
pm2 start server.js --name inventory-backend
pm2 save
pm2 startup
```
(The `pm2 startup` command will print another command — copy and run that
one too. It makes the app restart automatically if the server reboots.)

### Step 4: Test your backend
On your own computer, open a browser and go to:
```
http://YOUR_PUBLIC_IP:5000/api/health
```
You should see: `{"status":"ok","message":"Backend is running!"}`

🎉 Your backend and database are both live!

---

## PART 8: Host the Frontend

### Step 1: Point the frontend at your backend
On your own computer, open `frontend/config.js` in a text editor and change
this line:
```js
const API_URL = "http://YOUR_PUBLIC_IP:5000/api";
```
Replace `YOUR_PUBLIC_IP` with your real EC2 Public IPv4 address.

### Step 2: Create a bucket for the website
1. Go to **S3** → **Create bucket**
2. **Bucket name:** something like `my-inventory-website-2026`
3. **UNCHECK "Block all public access"** (this bucket needs to be public —
   it's just website files, not private data) and check the acknowledgment
   box
4. Click **Create bucket**

### Step 3: Turn on static website hosting
1. Click into your new bucket → **Properties** tab
2. Scroll to **"Static website hosting"** → click **Edit**
3. Choose **Enable**
4. **Index document:** `index.html`
5. Click **Save changes**
6. Note the **Bucket website endpoint URL** shown — this will be your
   website's address

### Step 4: Add a bucket policy to allow public reading
1. Go to the **Permissions** tab of your bucket
2. Scroll to **Bucket policy** → click **Edit**
3. Paste this in (replace `YOUR-BUCKET-NAME` with your actual bucket name):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::YOUR-BUCKET-NAME/*"
    }
  ]
}
```
4. Click **Save changes**

### Step 5: Upload your website files
1. Go to the **Objects** tab → click **Upload**
2. Click **Add files**, and select the contents of your `frontend` folder:
   `index.html`, `style.css`, `app.js`, and your edited `config.js`
3. Click **Upload**

### Step 6: Visit your live website!
Go to the **Bucket website endpoint URL** from Step 3. Your AI Inventory
Dashboard should load in the browser! 🎉

---

## PART 9: Test Everything End to End

1. Open your website URL
2. Click **"+ Add Item"** and add a product — it should appear in the table
   (this is saved in PostgreSQL, on your EC2 server)
3. Edit its stock — check the **"Recent Activity"** panel updates (this is
   your history table)
4. Type a question in the AI chat box, like *"What items are low on
   stock?"* — you should get an AI response (this also saves a transcript
   file to your S3 bucket — you can check by going to S3 → your
   transcripts bucket → refresh, and you'll see a new `.json` file appear
   under a `transcripts/` folder)

---

## Troubleshooting Tips

- **"Can't reach the backend" on the website** → Check `API_URL` in
  `frontend/config.js` matches your EC2 public IP exactly, including
  `http://` and `:5000/api`, and that you re-uploaded the file to S3 after
  changing it
- **AI chat doesn't respond** → SSH into your server and check
  `ANTHROPIC_API_KEY` in `backend/.env` is correct, then run
  `pm2 restart inventory-backend`
- **"password authentication failed" when running schema.sql** → Double
  check `DB_PASSWORD` in `.env` matches exactly what you set in Part 5,
  Step 3
- **Transcripts aren't appearing in S3** → Check the EC2 instance actually
  has `inventory-app-role` attached: EC2 console → your instance →
  "Security" tab → "IAM Role" should show the role name. If it's blank,
  select your instance → Actions → Security → "Modify IAM role" → attach it
- **EC2 Public IP changed after a restart** → By default EC2 gives you a
  new IP each time you stop/start it. To avoid this, allocate an **Elastic
  IP** (search "Elastic IP" in AWS console, allocate one, and associate it
  with your instance) — then your IP never changes, and you won't need to
  update `config.js` again

---

## Managing Costs

- EC2 `t2.micro` and small amounts of S3 storage are covered under the
  **AWS Free Tier** for 12 months
- Running PostgreSQL on the same server means you're only paying for
  **one** server instead of a server plus a separate database — this keeps
  costs lower than the RDS approach
- After the free tier, expect roughly **$8–15/month** for this small
  always-on setup (cheaper than adding RDS, which typically adds another
  $15+/month on its own)
- To avoid charges while learning: you can **stop** (not terminate) your
  EC2 instance from the EC2 console when you're not using it
