/*
# Add full_name to profiles
Adds a full_name column so users can set their display name on signup.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS full_name text;
