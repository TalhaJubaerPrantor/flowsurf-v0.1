-- =====================================================
-- DATABASE TRIGGERS AND FUNCTIONS
-- Automates common operations
-- =====================================================
-- Run this after 002_row_level_security.sql
-- =====================================================

-- =====================================================
-- AUTO-CREATE USER PROFILE
-- Automatically creates a profile when user signs up
-- =====================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger when new user is created in auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE FUNCTION public.handle_new_user();

-- =====================================================
-- AUTO-CREATE CANVAS HISTORY (LEGACY)
-- Automatically creates history entries for canvas changes
-- Note: New canvases should use canvas_events instead
-- =====================================================
CREATE OR REPLACE FUNCTION create_canvas_history_entry()
RETURNS TRIGGER AS $$
DECLARE
  next_version INTEGER;
BEGIN
  -- Get the next version number for this canvas
  SELECT COALESCE(MAX(version_number), 0) + 1 
  INTO next_version 
  FROM canvas_history 
  WHERE canvas_id = NEW.id;
  
  -- Only create history if content or title actually changed
  IF OLD IS NULL OR OLD.content IS DISTINCT FROM NEW.content OR OLD.title IS DISTINCT FROM NEW.title THEN
    INSERT INTO canvas_history (canvas_id, version_number, content, title, created_by)
    VALUES (NEW.id, next_version, NEW.content, NEW.title, NEW.user_id);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger for canvas updates
DROP TRIGGER IF EXISTS trigger_canvas_history ON canvases;
CREATE TRIGGER trigger_canvas_history
  AFTER INSERT OR UPDATE ON canvases
  FOR EACH ROW
  EXECUTE FUNCTION create_canvas_history_entry();

-- =====================================================
-- UPDATE TIMESTAMP FUNCTION
-- Automatically updates updated_at timestamp
-- =====================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to profiles table
DROP TRIGGER IF EXISTS update_profiles_updated_at ON profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Apply to canvases table
DROP TRIGGER IF EXISTS update_canvases_updated_at ON canvases;
CREATE TRIGGER update_canvases_updated_at
  BEFORE UPDATE ON canvases
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Apply to canvas_files table
DROP TRIGGER IF EXISTS update_canvas_files_updated_at ON canvas_files;
CREATE TRIGGER update_canvas_files_updated_at
  BEFORE UPDATE ON canvas_files
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

