CREATE TABLE IF NOT EXISTS subscription_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID REFERENCES users(id) ON DELETE CASCADE,
  tenant_id UUID,
  name TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  description TEXT,
  perks JSONB DEFAULT '[]',
  is_featured BOOLEAN DEFAULT false,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS creator_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  creator_id UUID REFERENCES users(id) ON DELETE CASCADE,
  tenant_id UUID,
  tier_id UUID REFERENCES subscription_tiers(id),
  tier_name TEXT,
  price NUMERIC(10,2) DEFAULT 0,
  status TEXT DEFAULT 'active',
  start_date TIMESTAMPTZ DEFAULT NOW(),
  end_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, creator_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS creator_subscriptions_creator_id ON creator_subscriptions(creator_id);
CREATE INDEX IF NOT EXISTS creator_subscriptions_user_id ON creator_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS subscription_tiers_creator_id ON subscription_tiers(creator_id);
