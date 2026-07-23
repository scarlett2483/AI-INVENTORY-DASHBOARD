-- ============================================================
-- AI Inventory Dashboard — Database Schema
-- This runs on PostgreSQL installed directly on your EC2 server
-- (no AWS RDS needed).
-- ============================================================

-- Table 1: products
-- Stores every inventory item currently in the system.
CREATE TABLE IF NOT EXISTS products (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    category      TEXT NOT NULL,
    sku           TEXT UNIQUE NOT NULL,
    stock         INTEGER NOT NULL DEFAULT 0,
    min_stock     INTEGER NOT NULL DEFAULT 0,
    max_stock     INTEGER NOT NULL DEFAULT 0,
    price         NUMERIC(10, 2) NOT NULL DEFAULT 0,
    sales         INTEGER NOT NULL DEFAULT 0,
    supplier      TEXT,
    notes         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Table 2: history
-- Every time a product is added, edited, or deleted, we write one
-- row here. This is your permanent "Recent Activity" log.
CREATE TABLE IF NOT EXISTS history (
    id            SERIAL PRIMARY KEY,
    action_type   TEXT NOT NULL,          -- 'add' | 'edit' | 'delete' | 'sale'
    description   TEXT NOT NULL,          -- human-readable summary, e.g. "Added Wireless Headphones"
    product_id    INTEGER,                -- nullable: product may have been deleted since
    product_name  TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful index for loading history newest-first quickly
CREATE INDEX IF NOT EXISTS idx_history_created_at ON history (created_at DESC);

-- A couple of starter products so the dashboard isn't empty on first run
INSERT INTO products (name, category, sku, stock, min_stock, max_stock, price, sales, supplier)
VALUES
    ('Wireless Headphones', 'Electronics', 'EL-001', 5, 20, 150, 2499, 30, 'TechMart'),
    ('Office Chair', 'Furniture', 'FU-002', 12, 5, 50, 8999, 8, 'FurnCo'),
    ('USB-C Cable 1m', 'Electronics', 'EL-003', 0, 30, 500, 299, 80, 'TechMart'),
    ('Notebook A4', 'Stationery', 'ST-004', 320, 50, 300, 49, 45, 'PaperWorld'),
    ('Hand Sanitizer 500ml', 'Health', 'HL-005', 8, 25, 200, 189, 60, 'HealthPlus')
ON CONFLICT (sku) DO NOTHING;
