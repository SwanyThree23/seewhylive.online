-- Migration 020: add video_url to streams for WatchParty video persistence
ALTER TABLE streams ADD COLUMN IF NOT EXISTS video_url TEXT;
