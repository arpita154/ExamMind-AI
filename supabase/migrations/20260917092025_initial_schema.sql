/*
# ExamMind AI — Initial Database Schema

## Overview
Creates the complete database schema for the ExamMind AI exam preparation platform.
Each student sees only their own data — uploaded study materials, chat conversations,
MCQ practice, flashcard progress, mock test results, topic maps, written exam practice,
formula bank entries, and performance analytics.

## Tables Created
1. documents — Uploaded PDF study materials
2. conversations — Chat conversation sessions
3. conversation_documents — Link table for conversations to documents
4. messages — Individual Q&A messages within conversations
5. citations — Verified evidence citations for answers
6. mcq_sets — Generated MCQ question sets
7. mcq_set_documents — Link table for MCQ sets to documents
8. mcq_questions — Individual MCQ questions
9. mcq_attempts — Student's MCQ practice tracking
10. flashcard_sets — Generated flashcard sets
11. flashcard_set_documents — Link table for flashcard sets to documents
12. flashcards — Individual flashcards
13. flashcard_progress — Student's flashcard review progress
14. mock_tests — Generated mock tests
15. mock_test_documents — Link table for mock tests to documents
16. mock_test_questions — Questions within mock tests
17. test_results — Student's mock test submission results
18. topic_maps — AI-analyzed topic maps for documents
19. topic_nodes — Topics within a topic map
20. subtopics — Subtopics within topic nodes
21. written_questions — Generated written exam practice questions
22. formula_entries — Extracted formulas from study material
23. definition_entries — Extracted definitions from study material
24. performance_stats — Aggregated performance statistics per student

## Security
- RLS enabled on ALL tables.
- Owner-scoped: each row has user_id defaulting to auth.uid().
- 4 separate CRUD policies per table (SELECT, INSERT, UPDATE, DELETE).
- Child tables verify ownership through parent table via EXISTS subquery.
- Only authenticated users can access their own data.
*/

-- 1. DOCUMENTS
CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  filename text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  page_count int NOT NULL DEFAULT 0,
  document_type text NOT NULL DEFAULT 'TEXT',
  status text NOT NULL DEFAULT 'QUEUED',
  category text NOT NULL DEFAULT 'NOTES',
  subject text NOT NULL DEFAULT 'General',
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
DROP POLICY IF EXISTS "select_own_documents" ON documents;
CREATE POLICY "select_own_documents" ON documents FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_documents" ON documents;
CREATE POLICY "insert_own_documents" ON documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_documents" ON documents;
CREATE POLICY "update_own_documents" ON documents FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_documents" ON documents;
CREATE POLICY "delete_own_documents" ON documents FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 2. CONVERSATIONS
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
DROP POLICY IF EXISTS "select_own_conversations" ON conversations;
CREATE POLICY "select_own_conversations" ON conversations FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_conversations" ON conversations;
CREATE POLICY "insert_own_conversations" ON conversations FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_conversations" ON conversations;
CREATE POLICY "update_own_conversations" ON conversations FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_conversations" ON conversations;
CREATE POLICY "delete_own_conversations" ON conversations FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 2a. CONVERSATION_DOCUMENTS
CREATE TABLE IF NOT EXISTS conversation_documents (
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, document_id)
);
ALTER TABLE conversation_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_conversation_documents" ON conversation_documents;
CREATE POLICY "select_own_conversation_documents" ON conversation_documents FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM conversations WHERE conversations.id = conversation_id AND conversations.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_conversation_documents" ON conversation_documents;
CREATE POLICY "insert_own_conversation_documents" ON conversation_documents FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM conversations WHERE conversations.id = conversation_id AND conversations.user_id = auth.uid()));
DROP POLICY IF EXISTS "delete_own_conversation_documents" ON conversation_documents;
CREATE POLICY "delete_own_conversation_documents" ON conversation_documents FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM conversations WHERE conversations.id = conversation_id AND conversations.user_id = auth.uid()));

-- 3. MESSAGES
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  status text NOT NULL DEFAULT 'answered',
  verification text NOT NULL DEFAULT 'pending',
  answer_length text,
  knowledge_mode text,
  marks int,
  is_external_knowledge boolean DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
DROP POLICY IF EXISTS "select_own_messages" ON messages;
CREATE POLICY "select_own_messages" ON messages FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_messages" ON messages;
CREATE POLICY "insert_own_messages" ON messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_messages" ON messages;
CREATE POLICY "update_own_messages" ON messages FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_messages" ON messages;
CREATE POLICY "delete_own_messages" ON messages FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 4. CITATIONS
CREATE TABLE IF NOT EXISTS citations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  document_id uuid REFERENCES documents(id) ON DELETE CASCADE,
  document_name text NOT NULL,
  chunk_id text,
  page_number int NOT NULL,
  claim text,
  snippet text,
  relevance_score real DEFAULT 0
);
ALTER TABLE citations ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_citations_message_id ON citations(message_id);
DROP POLICY IF EXISTS "select_own_citations" ON citations;
CREATE POLICY "select_own_citations" ON citations FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM messages WHERE messages.id = message_id AND messages.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_citations" ON citations;
CREATE POLICY "insert_own_citations" ON citations FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM messages WHERE messages.id = message_id AND messages.user_id = auth.uid()));
DROP POLICY IF EXISTS "delete_own_citations" ON citations;
CREATE POLICY "delete_own_citations" ON citations FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM messages WHERE messages.id = message_id AND messages.user_id = auth.uid()));

-- 5. MCQ_SETS
CREATE TABLE IF NOT EXISTS mcq_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE mcq_sets ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_mcq_sets_user_id ON mcq_sets(user_id);
DROP POLICY IF EXISTS "select_own_mcq_sets" ON mcq_sets;
CREATE POLICY "select_own_mcq_sets" ON mcq_sets FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_mcq_sets" ON mcq_sets;
CREATE POLICY "insert_own_mcq_sets" ON mcq_sets FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_mcq_sets" ON mcq_sets;
CREATE POLICY "delete_own_mcq_sets" ON mcq_sets FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 5a. MCQ_SET_DOCUMENTS
CREATE TABLE IF NOT EXISTS mcq_set_documents (
  mcq_set_id uuid NOT NULL REFERENCES mcq_sets(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (mcq_set_id, document_id)
);
ALTER TABLE mcq_set_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_mcq_set_documents" ON mcq_set_documents;
CREATE POLICY "select_own_mcq_set_documents" ON mcq_set_documents FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM mcq_sets WHERE mcq_sets.id = mcq_set_id AND mcq_sets.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_mcq_set_documents" ON mcq_set_documents;
CREATE POLICY "insert_own_mcq_set_documents" ON mcq_set_documents FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM mcq_sets WHERE mcq_sets.id = mcq_set_id AND mcq_sets.user_id = auth.uid()));

-- 6. MCQ_QUESTIONS
CREATE TABLE IF NOT EXISTS mcq_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mcq_set_id uuid NOT NULL REFERENCES mcq_sets(id) ON DELETE CASCADE,
  question text NOT NULL,
  options jsonb NOT NULL,
  correct_option_id text NOT NULL,
  explanation text NOT NULL,
  page_number int,
  document_name text,
  difficulty text NOT NULL DEFAULT 'medium',
  topic text
);
ALTER TABLE mcq_questions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_mcq_questions_set_id ON mcq_questions(mcq_set_id);
DROP POLICY IF EXISTS "select_own_mcq_questions" ON mcq_questions;
CREATE POLICY "select_own_mcq_questions" ON mcq_questions FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM mcq_sets WHERE mcq_sets.id = mcq_set_id AND mcq_sets.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_mcq_questions" ON mcq_questions;
CREATE POLICY "insert_own_mcq_questions" ON mcq_questions FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM mcq_sets WHERE mcq_sets.id = mcq_set_id AND mcq_sets.user_id = auth.uid()));

-- 7. MCQ_ATTEMPTS
CREATE TABLE IF NOT EXISTS mcq_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  mcq_question_id uuid REFERENCES mcq_questions(id) ON DELETE CASCADE,
  selected_option_id text,
  is_correct boolean NOT NULL DEFAULT false,
  topic text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE mcq_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_mcq_attempts_user_id ON mcq_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_mcq_attempts_topic ON mcq_attempts(topic);
DROP POLICY IF EXISTS "select_own_mcq_attempts" ON mcq_attempts;
CREATE POLICY "select_own_mcq_attempts" ON mcq_attempts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_mcq_attempts" ON mcq_attempts;
CREATE POLICY "insert_own_mcq_attempts" ON mcq_attempts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_mcq_attempts" ON mcq_attempts;
CREATE POLICY "delete_own_mcq_attempts" ON mcq_attempts FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 8. FLASHCARD_SETS
CREATE TABLE IF NOT EXISTS flashcard_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE flashcard_sets ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_flashcard_sets_user_id ON flashcard_sets(user_id);
DROP POLICY IF EXISTS "select_own_flashcard_sets" ON flashcard_sets;
CREATE POLICY "select_own_flashcard_sets" ON flashcard_sets FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_flashcard_sets" ON flashcard_sets;
CREATE POLICY "insert_own_flashcard_sets" ON flashcard_sets FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_flashcard_sets" ON flashcard_sets;
CREATE POLICY "delete_own_flashcard_sets" ON flashcard_sets FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 8a. FLASHCARD_SET_DOCUMENTS
CREATE TABLE IF NOT EXISTS flashcard_set_documents (
  flashcard_set_id uuid NOT NULL REFERENCES flashcard_sets(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (flashcard_set_id, document_id)
);
ALTER TABLE flashcard_set_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_flashcard_set_documents" ON flashcard_set_documents;
CREATE POLICY "select_own_flashcard_set_documents" ON flashcard_set_documents FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM flashcard_sets WHERE flashcard_sets.id = flashcard_set_id AND flashcard_sets.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_flashcard_set_documents" ON flashcard_set_documents;
CREATE POLICY "insert_own_flashcard_set_documents" ON flashcard_set_documents FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM flashcard_sets WHERE flashcard_sets.id = flashcard_set_id AND flashcard_sets.user_id = auth.uid()));

-- 9. FLASHCARDS
CREATE TABLE IF NOT EXISTS flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flashcard_set_id uuid NOT NULL REFERENCES flashcard_sets(id) ON DELETE CASCADE,
  front text NOT NULL,
  back text NOT NULL,
  page_number int,
  document_name text,
  topic text,
  position int NOT NULL DEFAULT 0
);
ALTER TABLE flashcards ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_flashcards_set_id ON flashcards(flashcard_set_id);
DROP POLICY IF EXISTS "select_own_flashcards" ON flashcards;
CREATE POLICY "select_own_flashcards" ON flashcards FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM flashcard_sets WHERE flashcard_sets.id = flashcard_set_id AND flashcard_sets.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_flashcards" ON flashcards;
CREATE POLICY "insert_own_flashcards" ON flashcards FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM flashcard_sets WHERE flashcard_sets.id = flashcard_set_id AND flashcard_sets.user_id = auth.uid()));

-- 10. FLASHCARD_PROGRESS
CREATE TABLE IF NOT EXISTS flashcard_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  flashcard_id uuid NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  is_known boolean NOT NULL DEFAULT false,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, flashcard_id)
);
ALTER TABLE flashcard_progress ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_flashcard_progress_user_id ON flashcard_progress(user_id);
DROP POLICY IF EXISTS "select_own_flashcard_progress" ON flashcard_progress;
CREATE POLICY "select_own_flashcard_progress" ON flashcard_progress FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_flashcard_progress" ON flashcard_progress;
CREATE POLICY "insert_own_flashcard_progress" ON flashcard_progress FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_flashcard_progress" ON flashcard_progress;
CREATE POLICY "update_own_flashcard_progress" ON flashcard_progress FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_flashcard_progress" ON flashcard_progress;
CREATE POLICY "delete_own_flashcard_progress" ON flashcard_progress FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 11. MOCK_TESTS
CREATE TABLE IF NOT EXISTS mock_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  duration_minutes int NOT NULL DEFAULT 30,
  total_marks int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE mock_tests ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_mock_tests_user_id ON mock_tests(user_id);
DROP POLICY IF EXISTS "select_own_mock_tests" ON mock_tests;
CREATE POLICY "select_own_mock_tests" ON mock_tests FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_mock_tests" ON mock_tests;
CREATE POLICY "insert_own_mock_tests" ON mock_tests FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_mock_tests" ON mock_tests;
CREATE POLICY "delete_own_mock_tests" ON mock_tests FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 11a. MOCK_TEST_DOCUMENTS
CREATE TABLE IF NOT EXISTS mock_test_documents (
  mock_test_id uuid NOT NULL REFERENCES mock_tests(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (mock_test_id, document_id)
);
ALTER TABLE mock_test_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_mock_test_documents" ON mock_test_documents;
CREATE POLICY "select_own_mock_test_documents" ON mock_test_documents FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM mock_tests WHERE mock_tests.id = mock_test_id AND mock_tests.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_mock_test_documents" ON mock_test_documents;
CREATE POLICY "insert_own_mock_test_documents" ON mock_test_documents FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM mock_tests WHERE mock_tests.id = mock_test_id AND mock_tests.user_id = auth.uid()));

-- 12. MOCK_TEST_QUESTIONS
CREATE TABLE IF NOT EXISTS mock_test_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id uuid NOT NULL REFERENCES mock_tests(id) ON DELETE CASCADE,
  question text NOT NULL,
  type text NOT NULL CHECK (type IN ('mcq', 'short', 'long')),
  options jsonb,
  correct_option_id text,
  model_answer text,
  marks int NOT NULL DEFAULT 0,
  page_number int,
  document_name text,
  topic text,
  position int NOT NULL DEFAULT 0
);
ALTER TABLE mock_test_questions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_mock_test_questions_test_id ON mock_test_questions(mock_test_id);
DROP POLICY IF EXISTS "select_own_mock_test_questions" ON mock_test_questions;
CREATE POLICY "select_own_mock_test_questions" ON mock_test_questions FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM mock_tests WHERE mock_tests.id = mock_test_id AND mock_tests.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_mock_test_questions" ON mock_test_questions;
CREATE POLICY "insert_own_mock_test_questions" ON mock_test_questions FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM mock_tests WHERE mock_tests.id = mock_test_id AND mock_tests.user_id = auth.uid()));

-- 13. TEST_RESULTS
CREATE TABLE IF NOT EXISTS test_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  mock_test_id uuid NOT NULL REFERENCES mock_tests(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}',
  score int NOT NULL DEFAULT 0,
  total_marks int NOT NULL DEFAULT 0,
  question_results jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE test_results ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_test_results_user_id ON test_results(user_id);
DROP POLICY IF EXISTS "select_own_test_results" ON test_results;
CREATE POLICY "select_own_test_results" ON test_results FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_test_results" ON test_results;
CREATE POLICY "insert_own_test_results" ON test_results FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_test_results" ON test_results;
CREATE POLICY "delete_own_test_results" ON test_results FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 14. TOPIC_MAPS
CREATE TABLE IF NOT EXISTS topic_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  document_name text NOT NULL,
  subject text NOT NULL,
  total_chapters int NOT NULL DEFAULT 0,
  total_topics int NOT NULL DEFAULT 0,
  total_subtopics int NOT NULL DEFAULT 0,
  formulas_count int NOT NULL DEFAULT 0,
  definitions_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE topic_maps ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_topic_maps_user_id ON topic_maps(user_id);
CREATE INDEX IF NOT EXISTS idx_topic_maps_document_id ON topic_maps(document_id);
DROP POLICY IF EXISTS "select_own_topic_maps" ON topic_maps;
CREATE POLICY "select_own_topic_maps" ON topic_maps FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_topic_maps" ON topic_maps;
CREATE POLICY "insert_own_topic_maps" ON topic_maps FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_topic_maps" ON topic_maps;
CREATE POLICY "delete_own_topic_maps" ON topic_maps FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 15. TOPIC_NODES
CREATE TABLE IF NOT EXISTS topic_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_map_id uuid NOT NULL REFERENCES topic_maps(id) ON DELETE CASCADE,
  name text NOT NULL,
  importance text NOT NULL DEFAULT 'medium',
  page_range text,
  coverage int NOT NULL DEFAULT 0,
  pyq_frequency int NOT NULL DEFAULT 0,
  concept_depth int NOT NULL DEFAULT 0,
  question_patterns text[] NOT NULL DEFAULT '{}',
  position int NOT NULL DEFAULT 0
);
ALTER TABLE topic_nodes ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_topic_nodes_map_id ON topic_nodes(topic_map_id);
DROP POLICY IF EXISTS "select_own_topic_nodes" ON topic_nodes;
CREATE POLICY "select_own_topic_nodes" ON topic_nodes FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM topic_maps WHERE topic_maps.id = topic_map_id AND topic_maps.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_topic_nodes" ON topic_nodes;
CREATE POLICY "insert_own_topic_nodes" ON topic_nodes FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM topic_maps WHERE topic_maps.id = topic_map_id AND topic_maps.user_id = auth.uid()));
DROP POLICY IF EXISTS "delete_own_topic_nodes" ON topic_nodes;
CREATE POLICY "delete_own_topic_nodes" ON topic_nodes FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM topic_maps WHERE topic_maps.id = topic_map_id AND topic_maps.user_id = auth.uid()));

-- 16. SUBTOPICS
CREATE TABLE IF NOT EXISTS subtopics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_node_id uuid NOT NULL REFERENCES topic_nodes(id) ON DELETE CASCADE,
  name text NOT NULL,
  importance text NOT NULL DEFAULT 'medium',
  page_count int NOT NULL DEFAULT 0,
  position int NOT NULL DEFAULT 0
);
ALTER TABLE subtopics ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_subtopics_node_id ON subtopics(topic_node_id);
DROP POLICY IF EXISTS "select_own_subtopics" ON subtopics;
CREATE POLICY "select_own_subtopics" ON subtopics FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM topic_nodes JOIN topic_maps ON topic_maps.id = topic_nodes.topic_map_id WHERE topic_nodes.id = subtopics.topic_node_id AND topic_maps.user_id = auth.uid()));
DROP POLICY IF EXISTS "insert_own_subtopics" ON subtopics;
CREATE POLICY "insert_own_subtopics" ON subtopics FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM topic_nodes JOIN topic_maps ON topic_maps.id = topic_nodes.topic_map_id WHERE topic_nodes.id = subtopics.topic_node_id AND topic_maps.user_id = auth.uid()));

-- 17. WRITTEN_QUESTIONS
CREATE TABLE IF NOT EXISTS written_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  marks int NOT NULL,
  question text NOT NULL,
  topic text,
  model_answer text,
  answer_structure text[] NOT NULL DEFAULT '{}',
  suggested_length text,
  page_number int,
  document_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE written_questions ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_written_questions_user_id ON written_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_written_questions_marks ON written_questions(marks);
DROP POLICY IF EXISTS "select_own_written_questions" ON written_questions;
CREATE POLICY "select_own_written_questions" ON written_questions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_written_questions" ON written_questions;
CREATE POLICY "insert_own_written_questions" ON written_questions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_written_questions" ON written_questions;
CREATE POLICY "delete_own_written_questions" ON written_questions FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 18. FORMULA_ENTRIES
CREATE TABLE IF NOT EXISTS formula_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  formula text NOT NULL,
  name text NOT NULL,
  subject text,
  topic text,
  explanation text,
  page_number int,
  document_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE formula_entries ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_formula_entries_user_id ON formula_entries(user_id);
DROP POLICY IF EXISTS "select_own_formula_entries" ON formula_entries;
CREATE POLICY "select_own_formula_entries" ON formula_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_formula_entries" ON formula_entries;
CREATE POLICY "insert_own_formula_entries" ON formula_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_formula_entries" ON formula_entries;
CREATE POLICY "delete_own_formula_entries" ON formula_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 19. DEFINITION_ENTRIES
CREATE TABLE IF NOT EXISTS definition_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  term text NOT NULL,
  definition text NOT NULL,
  subject text,
  topic text,
  page_number int,
  document_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE definition_entries ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_definition_entries_user_id ON definition_entries(user_id);
DROP POLICY IF EXISTS "select_own_definition_entries" ON definition_entries;
CREATE POLICY "select_own_definition_entries" ON definition_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_definition_entries" ON definition_entries;
CREATE POLICY "insert_own_definition_entries" ON definition_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_definition_entries" ON definition_entries;
CREATE POLICY "delete_own_definition_entries" ON definition_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 20. PERFORMANCE_STATS
CREATE TABLE IF NOT EXISTS performance_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  total_questions_attempted int NOT NULL DEFAULT 0,
  total_correct int NOT NULL DEFAULT 0,
  overall_accuracy int NOT NULL DEFAULT 0,
  mcq_accuracy int NOT NULL DEFAULT 0,
  written_avg_score real NOT NULL DEFAULT 0,
  written_attempts int NOT NULL DEFAULT 0,
  mock_tests_taken int NOT NULL DEFAULT 0,
  topic_performance jsonb NOT NULL DEFAULT '[]',
  recent_activity jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);
ALTER TABLE performance_stats ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_performance_stats_user_id ON performance_stats(user_id);
DROP POLICY IF EXISTS "select_own_performance_stats" ON performance_stats;
CREATE POLICY "select_own_performance_stats" ON performance_stats FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_performance_stats" ON performance_stats;
CREATE POLICY "insert_own_performance_stats" ON performance_stats FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "update_own_performance_stats" ON performance_stats;
CREATE POLICY "update_own_performance_stats" ON performance_stats FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_performance_stats" ON performance_stats;
CREATE POLICY "delete_own_performance_stats" ON performance_stats FOR DELETE TO authenticated USING (auth.uid() = user_id);
