/*
# Exam Profiles + User Roles Schema

## Overview
Adds exam_profiles table for configurable exam settings.
Enables configurable exam profiles that drive question style, difficulty, and marks distribution.

## New Tables
1. exam_profiles — Configurable exam settings (exam name, level, subject, marks pattern, difficulty, language, duration)
2. user_exam_selection — Links a user to their currently active exam profile

## Security
- RLS enabled on both new tables
- Owner-scoped CRUD policies on both tables
*/

-- 1. EXAM_PROFILES
CREATE TABLE IF NOT EXISTS exam_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  education_level text NOT NULL DEFAULT 'college',
  class_or_degree text,
  subject text NOT NULL,
  total_marks int NOT NULL DEFAULT 70,
  duration_minutes int NOT NULL DEFAULT 180,
  marks_distribution jsonb NOT NULL DEFAULT '{"2": 0, "4": 0, "6": 0, "8": 0}'::jsonb,
  difficulty_distribution jsonb NOT NULL DEFAULT '{"easy": 20, "medium": 50, "hard": 30}'::jsonb,
  language text NOT NULL DEFAULT 'en',
  question_types text[] NOT NULL DEFAULT '{mcq,short,long}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE exam_profiles ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_exam_profiles_user_id ON exam_profiles(user_id);

DROP POLICY IF EXISTS "select_own_exam_profiles" ON exam_profiles;
CREATE POLICY "select_own_exam_profiles" ON exam_profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_exam_profiles" ON exam_profiles;
CREATE POLICY "insert_own_exam_profiles" ON exam_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_exam_profiles" ON exam_profiles;
CREATE POLICY "update_own_exam_profiles" ON exam_profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_exam_profiles" ON exam_profiles;
CREATE POLICY "delete_own_exam_profiles" ON exam_profiles FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 2. USER_EXAM_SELECTION
CREATE TABLE IF NOT EXISTS user_exam_selection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_profile_id uuid NOT NULL REFERENCES exam_profiles(id) ON DELETE CASCADE,
  selected_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

ALTER TABLE user_exam_selection ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_user_exam_selection_user_id ON user_exam_selection(user_id);

DROP POLICY IF EXISTS "select_own_user_exam_selection" ON user_exam_selection;
CREATE POLICY "select_own_user_exam_selection" ON user_exam_selection FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_user_exam_selection" ON user_exam_selection;
CREATE POLICY "insert_own_user_exam_selection" ON user_exam_selection FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_user_exam_selection" ON user_exam_selection;
CREATE POLICY "update_own_user_exam_selection" ON user_exam_selection FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_user_exam_selection" ON user_exam_selection;
CREATE POLICY "delete_own_user_exam_selection" ON user_exam_selection FOR DELETE TO authenticated USING (auth.uid() = user_id);
