CREATE TABLE IF NOT EXISTS practice_fixed_installments (
 checkout_session_id TEXT PRIMARY KEY NOT NULL,
 stripe_payment_intent_id TEXT UNIQUE NOT NULL,
 booking_id TEXT NOT NULL UNIQUE,
 plan TEXT NOT NULL CHECK(plan IN ('6-2','6-3','12-2','12-3')),
 stripe_price_id TEXT NOT NULL,
 stripe_customer_id TEXT NOT NULL,
 first_due_at INTEGER NOT NULL,
 schedule_id TEXT UNIQUE,
 creating_since INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','scheduled','needs_review'))
);
