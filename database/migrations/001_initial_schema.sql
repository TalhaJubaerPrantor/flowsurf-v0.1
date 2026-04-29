-- =====================================================
-- INITIAL SCHEMA SETUP
-- Creates all core tables for Flowsurf application
-- =====================================================
-- Run this first when setting up a new database
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- PROFILES TABLE
-- Extends Supabase auth.users with additional user data
-- =====================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255),
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- =====================================================
-- CANVASES TABLE
-- Stores user's canvas projects
-- =====================================================
CREATE TABLE IF NOT EXISTS canvases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title VARCHAR(255) DEFAULT 'Untitled' NOT NULL,
  content JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_canvases_user_id ON canvases(user_id);
CREATE INDEX IF NOT EXISTS idx_canvases_created_at ON canvases(created_at DESC);

-- =====================================================
-- CANVAS FILES TABLE
-- Stores uploaded files attached to canvas nodes
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  file_data BYTEA,
  file_url TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_files_canvas_id ON canvas_files(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_files_node_id ON canvas_files(node_id);
CREATE INDEX IF NOT EXISTS idx_canvas_files_file_type ON canvas_files(file_type);

-- =====================================================
-- CANVAS EVENTS TABLE (Event Sourcing)
-- Stores individual canvas changes for efficient history
-- Saves ~98% storage compared to full-state history
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_data JSONB NOT NULL,
  user_id UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_events_canvas_id ON canvas_events(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_events_type ON canvas_events(event_type);
CREATE INDEX IF NOT EXISTS idx_canvas_events_created_at ON canvas_events(created_at);
CREATE INDEX IF NOT EXISTS idx_canvas_events_canvas_time ON canvas_events(canvas_id, created_at);

-- =====================================================
-- CANVAS HISTORY TABLE (LEGACY - for backward compatibility)
-- Older approach storing full canvas state
-- New canvases should use canvas_events instead
-- =====================================================
CREATE TABLE IF NOT EXISTS canvas_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content JSONB NOT NULL,
  title TEXT NOT NULL,
  change_description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_canvas_history_canvas_id ON canvas_history(canvas_id);
CREATE INDEX IF NOT EXISTS idx_canvas_history_version ON canvas_history(canvas_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_canvas_history_created_at ON canvas_history(created_at DESC);

