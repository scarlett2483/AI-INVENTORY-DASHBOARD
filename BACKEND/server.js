// server.js
// This is the "brain" of the app. It listens for requests from the
// frontend, talks to PostgreSQL for data, and talks to the Anthropic
// API for the AI chat feature. Run it with: pm2 start server.js

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const pool = require("./db");
const { saveTranscript } = require("./s3");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// ------------------------------------------------------------------
// Health check — used to confirm the server is alive
// ------------------------------------------------------------------
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "Backend is running!" });
});

// ------------------------------------------------------------------
// PRODUCTS
// ------------------------------------------------------------------

// Get every product
app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load products" });
  }
});

// Add a new product
app.post("/api/products", async (req, res) => {
  const { name, category, sku, stock, min_stock, max_stock, price, sales, supplier, notes } = req.body;

  if (!name || !category || !sku) {
    return res.status(400).json({ error: "name, category, and sku are required" });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (name, category, sku, stock, min_stock, max_stock, price, sales, supplier, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [name, category, sku, stock || 0, min_stock || 0, max_stock || 0, price || 0, sales || 0, supplier || "", notes || ""]
    );
    const product = result.rows[0];

    await pool.query(
      `INSERT INTO history (action_type, description, product_id, product_name)
       VALUES ('add', $1, $2, $3)`,
      [`Added ${product.name}`, product.id, product.name]
    );

    res.status(201).json(product);
  } catch (err) {
    console.error(err);
    if (err.code === "23505") {
      return res.status(409).json({ error: "A product with that SKU already exists" });
    }
    res.status(500).json({ error: "Failed to add product" });
  }
});

// Edit an existing product
app.put("/api/products/:id", async (req, res) => {
  const { id } = req.params;
  const { name, category, sku, stock, min_stock, max_stock, price, sales, supplier, notes } = req.body;

  try {
    const result = await pool.query(
      `UPDATE products
       SET name=$1, category=$2, sku=$3, stock=$4, min_stock=$5, max_stock=$6,
           price=$7, sales=$8, supplier=$9, notes=$10, updated_at=now()
       WHERE id=$11
       RETURNING *`,
      [name, category, sku, stock, min_stock, max_stock, price, sales, supplier, notes, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Product not found" });
    }
    const product = result.rows[0];

    await pool.query(
      `INSERT INTO history (action_type, description, product_id, product_name)
       VALUES ('edit', $1, $2, $3)`,
      [`Updated ${product.name}`, product.id, product.name]
    );

    res.json(product);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update product" });
  }
});

// Delete a product
app.delete("/api/products/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query("DELETE FROM products WHERE id=$1 RETURNING *", [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Product not found" });
    }
    const product = result.rows[0];

    await pool.query(
      `INSERT INTO history (action_type, description, product_id, product_name)
       VALUES ('delete', $1, $2, $3)`,
      [`Deleted ${product.name}`, product.id, product.name]
    );

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete product" });
  }
});

// ------------------------------------------------------------------
// HISTORY
// ------------------------------------------------------------------
app.get("/api/history", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM history ORDER BY created_at DESC LIMIT 100"
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load history" });
  }
});

// ------------------------------------------------------------------
// AI CHAT — calls Anthropic's API, then saves a transcript to S3
// ------------------------------------------------------------------
app.post("/api/chat", async (req, res) => {
  const { message } = req.body;
  if (!message) {
    return res.status(400).json({ error: "message is required" });
  }

  try {
    const productsResult = await pool.query("SELECT * FROM products");
    const products = productsResult.rows;

    const context = products
      .map(
        (p) =>
          `${p.name} (${p.category}) — stock: ${p.stock}, min: ${p.min_stock}, max: ${p.max_stock}, price: ${p.price}, monthly sales: ${p.sales}`
      )
      .join("\n");

    const anthropicResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 500,
        system:
          "You are an inventory assistant. Answer questions about the store's stock using only the product data provided. Be concise and practical.",
        messages: [
          {
            role: "user",
            content: `Here is the current inventory:\n${context}\n\nQuestion: ${message}`,
          },
        ],
      }),
    });

    if (!anthropicResponse.ok) {
      const errText = await anthropicResponse.text();
      console.error("Anthropic API error:", errText);
      return res.status(502).json({ error: "AI service error" });
    }

    const data = await anthropicResponse.json();
    const answer = data.content?.[0]?.text || "Sorry, I couldn't generate a response.";

    // Save the transcript to S3 (fire-and-forget — don't block the reply on it)
    saveTranscript(message, answer).catch((err) =>
      console.error("Failed to save transcript to S3:", err)
    );

    res.json({ answer });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to get AI response" });
  }
});

app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
