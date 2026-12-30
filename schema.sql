-- RSMS SaaS schema (PostgreSQL 16). Re-runnable.
CREATE TABLE IF NOT EXISTS shops (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  owner_email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',      -- active | suspended | deactivated
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER REFERENCES shops(id),       -- NULL only for the super admin
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,                          -- superadmin | Owner | Manager | Cashier | Accountant
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  plan TEXT NOT NULL,                          -- demo | trial | monthly | yearly
  status TEXT NOT NULL DEFAULT 'active',       -- active | expired | cancelled
  starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sub_shop ON subscriptions(shop_id);

CREATE TABLE IF NOT EXISTS settings (
  shop_id INTEGER PRIMARY KEY REFERENCES shops(id),
  data JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cat_shop ON categories(shop_id);

CREATE TABLE IF NOT EXISTS brands (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_brand_shop ON brands(shop_id);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  sku TEXT NOT NULL,
  barcode TEXT,
  name TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id),
  brand_id INTEGER REFERENCES brands(id),
  unit TEXT DEFAULT 'pcs',
  purchase_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  selling_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  wholesale_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  expiry DATE,
  description TEXT,
  image_url TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  deleted BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shop_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_product_shop ON products(shop_id);

-- Business tables (sales, purchases, ledger, expenses) are shop-scoped and ready
-- for the API sync phase; the front end currently keeps them in browser storage.
CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  notes TEXT,
  type TEXT DEFAULT 'Retail',
  credit_limit NUMERIC(12,2) DEFAULT 0,
  opening_balance NUMERIC(12,2) DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cust_shop ON customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_cust_phone ON customers(shop_id, phone);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  name TEXT NOT NULL, phone TEXT
);
CREATE INDEX IF NOT EXISTS idx_sup_shop ON suppliers(shop_id);

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  invoice_no TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id),
  subtotal NUMERIC(12,2), discount NUMERIC(12,2), tax NUMERIC(12,2),
  grand_total NUMERIC(12,2), paid NUMERIC(12,2), credit_amount NUMERIC(12,2),
  status TEXT NOT NULL DEFAULT 'completed',
  by_user TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (shop_id, invoice_no)
);
CREATE INDEX IF NOT EXISTS idx_sales_shop ON sales(shop_id);

CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  expense_date DATE NOT NULL, category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL, method TEXT, description TEXT, by_user TEXT
);
CREATE INDEX IF NOT EXISTS idx_exp_shop ON expenses(shop_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER REFERENCES shops(id),
  at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  by_user TEXT, action TEXT, detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_shop ON audit_log(shop_id);