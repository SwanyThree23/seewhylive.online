-- Chatter Social integration: account linking and unified event feed

CREATE TABLE IF NOT EXISTS public.platform_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('chatter')),
    external_handle TEXT NOT NULL,
    rtmp_ingest_url TEXT,
    rtmp_stream_key TEXT,
    webhook_secret TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, platform)
);

CREATE TABLE IF NOT EXISTS public.unified_room_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id TEXT NOT NULL,
    source_platform TEXT NOT NULL CHECK (source_platform IN ('seewhy', 'chatter')),
    event_type TEXT NOT NULL CHECK (event_type IN ('chat', 'paid_tip', 'question', 'room_status')),
    sender_name TEXT NOT NULL,
    sender_avatar TEXT,
    content TEXT NOT NULL,
    amount NUMERIC(10, 2) DEFAULT 0.00,
    currency TEXT DEFAULT 'USD',
    is_highlighted BOOLEAN DEFAULT false,
    raw_payload JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.platform_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unified_room_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own connections"
    ON public.platform_connections FOR ALL
    USING (auth.uid() = user_id);

CREATE POLICY "Anyone can read live events"
    ON public.unified_room_events FOR SELECT
    USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.unified_room_events;

CREATE INDEX IF NOT EXISTS idx_unified_events_room_created
    ON public.unified_room_events (room_id, created_at DESC);
