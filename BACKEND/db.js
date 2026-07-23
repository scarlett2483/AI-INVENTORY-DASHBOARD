// db.js
// This file sets up ONE connection pool to PostgreSQL that the rest
// of the backend re-uses. Because the database runs on the SAME EC2
// server as this backend, DB_HOST is normally just "localhost".

const { Pool } = require("pg");

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || "inventory_db",
  user: process.env.DB_USER || "inventory_app",
  password: process.env.DB_PASSWORD,
});

pool.on("error", (err) => {
  console.error("Unexpected database error:", err);
});

module.exports = pool;
