/*
  DSA practice centre: an A2Z-aligned roadmap, original problems, and per-user
  progress.

  REVIEW BEFORE APPLYING:
  - Additive only. Creates three tables, indexes, triggers, RLS policies, and
    seeds 19 original ExamMind problems.
  - The topic order follows the publicly linked Striver A2Z DSA Sheet
    (takeuforward.org). Only the module names, step numbers, order, and a link
    are used. No third-party problem statement, editorial, or solution text is
    copied or redistributed.
  - Problems/topics are read-only for authenticated users; progress is
    owner-scoped.
  - Code execution itself is not in this schema: the UI runs JavaScript in a
    network-denied browser sandbox. No server-side runner is claimed.
*/

CREATE TABLE IF NOT EXISTS public.dsa_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0,
  a2z_step int,
  a2z_url text NOT NULL DEFAULT 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent upgrade for databases that applied an earlier draft before this
-- file was finalised. These columns are new; no data is removed.
ALTER TABLE public.dsa_topics ADD COLUMN IF NOT EXISTS a2z_step int;
ALTER TABLE public.dsa_topics ADD COLUMN IF NOT EXISTS a2z_url text NOT NULL
  DEFAULT 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';

CREATE UNIQUE INDEX IF NOT EXISTS idx_dsa_topics_a2z_step
  ON public.dsa_topics (a2z_step)
  WHERE a2z_step IS NOT NULL;

ALTER TABLE public.dsa_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_dsa_topics" ON public.dsa_topics;
CREATE POLICY "select_dsa_topics" ON public.dsa_topics
  FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.dsa_problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.dsa_topics(id) ON DELETE CASCADE,
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  prompt text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  sample_input text NOT NULL DEFAULT '',
  sample_output text NOT NULL DEFAULT '',
  hint text,
  estimated_minutes int NOT NULL DEFAULT 15 CHECK (estimated_minutes BETWEEN 5 AND 180),
  source_label text NOT NULL DEFAULT 'ExamMind original',
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.dsa_problems ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_dsa_problems_topic
  ON public.dsa_problems (topic_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_dsa_problems_difficulty
  ON public.dsa_problems (difficulty);

DROP POLICY IF EXISTS "select_dsa_problems" ON public.dsa_problems;
CREATE POLICY "select_dsa_problems" ON public.dsa_problems
  FOR SELECT TO authenticated USING (is_active);

CREATE TABLE IF NOT EXISTS public.dsa_progress (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  problem_id uuid NOT NULL REFERENCES public.dsa_problems(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'attempted', 'solved', 'revisit')),
  notes text NOT NULL DEFAULT '',
  last_code text,
  language text NOT NULL DEFAULT 'javascript'
    CHECK (language IN ('javascript')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, problem_id)
);

ALTER TABLE public.dsa_progress ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_dsa_progress_user_status
  ON public.dsa_progress (user_id, status);

DROP POLICY IF EXISTS "select_own_dsa_progress" ON public.dsa_progress;
CREATE POLICY "select_own_dsa_progress" ON public.dsa_progress
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_dsa_progress" ON public.dsa_progress;
CREATE POLICY "insert_own_dsa_progress" ON public.dsa_progress
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "update_own_dsa_progress" ON public.dsa_progress;
CREATE POLICY "update_own_dsa_progress" ON public.dsa_progress
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_dsa_progress" ON public.dsa_progress;
CREATE POLICY "delete_own_dsa_progress" ON public.dsa_progress
  FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP TRIGGER IF EXISTS trg_dsa_progress_updated_at ON public.dsa_progress;
CREATE TRIGGER trg_dsa_progress_updated_at
  BEFORE UPDATE ON public.dsa_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_library_updated_at();

GRANT SELECT ON public.dsa_topics TO authenticated;
GRANT SELECT ON public.dsa_problems TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dsa_progress TO authenticated;

-- ---------------------------------------------------------------------------
-- A2Z-aligned roadmap. Only module names/order are used; descriptions are
-- original ExamMind summaries.
-- ---------------------------------------------------------------------------
INSERT INTO public.dsa_topics (name, slug, description, sort_order, a2z_step, a2z_url) VALUES
  ('Sorting', 'sorting', 'Compare, swap, and choose the right sort for the constraints.', 10, 1, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Arrays', 'arrays', 'Indexing, prefix sums, sliding windows, and in-place updates.', 20, 2, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Hashing', 'hashing', 'Sets, maps, duplicate detection, and counting.', 30, 3, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Binary search', 'binary-search', 'Monotonic predicates, bounds, and search-on-answer.', 40, 4, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Strings (basic and medium)', 'strings', 'Scanning, frequency counting, and pattern checks.', 50, 5, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Recursion', 'recursion', 'Subproblems, backtracking, and pruning the search tree.', 60, 6, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Linked list', 'linked-list', 'Traversal, reversal, and pointer manipulation.', 70, 7, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Bit manipulation', 'bit-manipulation', 'XOR tricks, bit masks, and constant-space reasoning.', 80, 8, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Greedy algorithms', 'greedy', 'Interval scheduling and local-choice proofs.', 90, 9, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Sliding window / two pointer', 'sliding-window-two-pointer', 'Sorted-array scans, window boundaries, and pair sums.', 100, 10, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Stack / queues', 'stack-queues', 'Nesting, monotonic stacks, and FIFO processing.', 110, 11, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Binary trees', 'binary-trees', 'Traversal, depth, and recursive structure.', 120, 12, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Binary search trees', 'binary-search-trees', 'Ordered insertion, search paths, and range queries.', 130, 13, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Heaps', 'heaps', 'Priority queues, top-k selection, and streaming order.', 140, 14, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Graphs', 'graphs', 'Components, traversal, and connectivity.', 150, 15, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Dynamic programming', 'dynamic-programming', 'Overlapping subproblems and state transitions.', 160, 16, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Tries', 'tries', 'Prefix trees, autocomplete, and word counting.', 170, 17, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Strings (advanced algorithms)', 'strings-advanced', 'Periods, prefix functions, and pattern matching.', 180, 18, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet'),
  ('Maths', 'maths', 'Digit properties, number theory, and modular arithmetic.', 190, 19, 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet')
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    sort_order = EXCLUDED.sort_order,
    a2z_step = EXCLUDED.a2z_step,
    a2z_url = EXCLUDED.a2z_url;

-- ---------------------------------------------------------------------------
-- Original problems (ExamMind-authored prompts; no Striver/LeetCode text)
-- ---------------------------------------------------------------------------
INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Stable Sort Check',
  'stable-sort-check',
  $p$Read n, followed by n pairs: a value and a one-word label. Sort the pairs by value in non-decreasing order. If two pairs share the same value, keep their original input order. Print the labels in the final order, one per line.

Constraints: 1 <= n <= 100,000; values fit in a 32-bit integer.$p$,
  'easy',
  E'5\n3 a\n1 b\n3 c\n2 d\n1 e',
  E'b\ne\nd\na\nc',
  'A comparison sort is stable when equal values never swap past each other. Track the original index as a tie-breaker.',
  15,
  10
FROM public.dsa_topics t
WHERE t.slug = 'sorting'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Running Sum',
  'running-sum',
  $p$Read n, followed by n integers. Print their prefix sums separated by single spaces. The i-th printed value must be the sum of the first i input numbers.

Constraints: 1 <= n <= 1000; each value is between -10^9 and 10^9.$p$,
  'easy',
  E'5\n1 2 3 4 5',
  '1 3 6 10 15',
  'Carry one running total while scanning left to right.',
  10,
  20
FROM public.dsa_topics t
WHERE t.slug = 'arrays'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'First Repeated Value',
  'first-repeated-value',
  $p$Read n, followed by n integers. Scanning left to right, print the first value that has already appeared earlier in the sequence. If no value repeats, print -1.

Constraints: 1 <= n <= 100,000.$p$,
  'easy',
  E'6\n4 7 4 9 7 1',
  '4',
  'Remember which values you have seen; the second occurrence is the answer.',
  10,
  30
FROM public.dsa_topics t
WHERE t.slug = 'hashing'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Lower Bound',
  'lower-bound',
  $p$Read n and a target, then n integers sorted in ascending order. Print the 0-based index of the first value that is greater than or equal to the target. If no such value exists, print n.

Constraints: 1 <= n <= 200,000.$p$,
  'medium',
  E'5 6\n1 3 5 7 9',
  '3',
  'Keep a half-open search range and narrow it until the first valid index remains.',
  15,
  40
FROM public.dsa_topics t
WHERE t.slug = 'binary-search'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Vowel Counter',
  'vowel-counter',
  $p$Read one line of text. Count the letters a, e, i, o, u without regard to case. Print a single integer.

Constraints: the line length is at most 10,000 characters.$p$,
  'easy',
  'Study Notes',
  '3',
  'Normalise the input to lowercase, then count membership in a small set.',
  10,
  50
FROM public.dsa_topics t
WHERE t.slug = 'strings'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'N-Queens Count',
  'n-queens-count',
  $p$Read n. Print the number of distinct ways to place n queens on an n x n board so that no two queens share a row, column, or diagonal.

Constraints: 1 <= n <= 9.$p$,
  'hard',
  '4',
  '2',
  'Place one queen per row and track occupied columns and both diagonals.',
  30,
  60
FROM public.dsa_topics t
WHERE t.slug = 'recursion'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Reverse a Linked List',
  'reverse-linked-list',
  $p$Read n, followed by n integers. Treat them as a singly linked list in input order. Print the list values in reverse order, separated by spaces. Do not sort the values.

Constraints: 0 <= n <= 100,000. For n = 0 print an empty line.$p$,
  'medium',
  E'4\n10 20 30 40',
  '40 30 20 10',
  'Reversing a list changes links, not the values. A stack is an acceptable first solution.',
  15,
  70
FROM public.dsa_topics t
WHERE t.slug = 'linked-list'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Unique in Pairs',
  'unique-in-pairs',
  $p$Read n, followed by n integers. Every value appears exactly twice except one value, which appears once. Print the value that appears once.

Constraints: 1 <= n <= 200,001 and n is odd; each value fits in a 32-bit integer.$p$,
  'easy',
  E'5\n7 3 7 9 3',
  '9',
  'XOR is its own inverse: a ^ a = 0. Try one pass with no extra storage.',
  10,
  80
FROM public.dsa_topics t
WHERE t.slug = 'bit-manipulation'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Maximum Non-overlapping Intervals',
  'max-non-overlapping-intervals',
  $p$Read n, then n intervals written as start end. A person can attend intervals that do not overlap; an interval ending at time t may be followed by one starting at t. Print the maximum number of intervals that can be attended.

Constraints: 1 <= n <= 100,000; all times fit in a 32-bit integer.$p$,
  'medium',
  E'4\n1 3\n2 5\n4 6\n6 8',
  '3',
  'Among remaining intervals, choosing the one that ends earliest leaves the most room.',
  20,
  90
FROM public.dsa_topics t
WHERE t.slug = 'greedy'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Pair Sum in a Sorted Array',
  'pair-sum-sorted',
  $p$Read n and a target, then n integers sorted in non-decreasing order. Print YES if two distinct positions contain values that add up to the target. Otherwise print NO.

Constraints: 2 <= n <= 200,000.$p$,
  'medium',
  E'5 9\n1 3 4 6 8',
  'YES',
  'Start one pointer at each end. Move the pointer that makes the sum too large or too small.',
  15,
  100
FROM public.dsa_topics t
WHERE t.slug = 'sliding-window-two-pointer'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Balanced Brackets',
  'balanced-brackets',
  $p$Read one line containing only the characters (), [], and {}. Print YES if every opening bracket is closed by the matching type in the correct order. Otherwise print NO.

Constraints: the line length is at most 100,000.$p$,
  'medium',
  '{[()]}',
  'YES',
  'A stack should contain the most recent unmatched opening bracket.',
  15,
  110
FROM public.dsa_topics t
WHERE t.slug = 'stack-queues'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Tree Height',
  'tree-height',
  $p$Read n, then n-1 undirected edges. The nodes are numbered 1 through n and the edges always form a tree. Root the tree at node 1. Print its height, measured as the maximum number of edges from the root to any node.

Constraints: 1 <= n <= 100,000. A single-node tree has height 0.$p$,
  'medium',
  E'5\n1 2\n1 3\n2 4\n2 5',
  '2',
  'Build adjacency lists, then run a depth-first traversal that tracks depth.',
  20,
  120
FROM public.dsa_topics t
WHERE t.slug = 'binary-trees'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'BST Search Steps',
  'bst-search-steps',
  $p$Read n, followed by n distinct integers that are inserted into an initially empty binary search tree in the given order. Then read a target value. Print the number of nodes compared while searching for the target, or -1 if the target is absent. Count the root as the first comparison.

Constraints: 1 <= n <= 100,000; all values are distinct.$p$,
  'medium',
  E'5\n8 3 10 1 6\n6',
  '3',
  'At each node, go left when the target is smaller and right when it is larger.',
  15,
  130
FROM public.dsa_topics t
WHERE t.slug = 'binary-search-trees'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'K Smallest Values',
  'k-smallest-values',
  $p$Read n and k, followed by n integers. Print the k smallest values in non-decreasing order, separated by single spaces.

Constraints: 1 <= n <= 200,000; 1 <= k <= n; values fit in a 32-bit integer.$p$,
  'medium',
  E'6 3\n7 2 9 4 1 5',
  '1 2 4',
  'A max-heap of size k keeps the smallest k values seen so far.',
  15,
  140
FROM public.dsa_topics t
WHERE t.slug = 'heaps'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Connected Components',
  'connected-components',
  $p$Read n and m, then m undirected edges written as pairs u v. Print the number of connected components among nodes 1 through n.

Constraints: 1 <= n <= 100,000; 0 <= m <= 200,000; no self-loops.$p$,
  'medium',
  E'5 3\n1 2\n2 3\n5 4',
  '2',
  'Either traverse every unvisited node or use a union-find structure.',
  20,
  150
FROM public.dsa_topics t
WHERE t.slug = 'graphs'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Climbing Ways',
  'climbing-ways',
  $p$Read n. You may climb one or two steps at a time. Print the number of distinct ways to reach exactly step n, modulo 1,000,000,007.

Constraints: 1 <= n <= 1,000,000.$p$,
  'easy',
  '5',
  '8',
  'The number of ways to reach n depends only on the previous two values.',
  15,
  160
FROM public.dsa_topics t
WHERE t.slug = 'dynamic-programming'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Prefix Count',
  'prefix-count',
  $p$Read n, followed by n lowercase words. Then read q, followed by q lowercase prefixes. For each prefix, print how many of the n words start with that prefix.

Constraints: 1 <= n, q <= 50,000; the total length of all words and prefixes is at most 200,000.$p$,
  'medium',
  E'4\napple app apply apt\n3\napp\nap\nbat',
  E'3\n4\n0',
  'Store words in a prefix tree and keep a count in every node.',
  20,
  170
FROM public.dsa_topics t
WHERE t.slug = 'tries'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Smallest Period',
  'smallest-period',
  $p$Read one lowercase string s. Print the smallest positive integer p such that s[i] = s[i-p] for every index i >= p. In other words, s is made by repeating its first p characters one or more times.

Constraints: 1 <= length of s <= 200,000.$p$,
  'hard',
  'abcabcabc',
  '3',
  'Build the prefix function. The smallest period is n minus the longest proper border when it divides n evenly.',
  25,
  180
FROM public.dsa_topics t
WHERE t.slug = 'strings-advanced'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

INSERT INTO public.dsa_problems
  (topic_id, title, slug, prompt, difficulty, sample_input, sample_output, hint, estimated_minutes, sort_order)
SELECT t.id,
  'Digital Root',
  'digital-root',
  $p$Read a non-negative integer n with at most 19 digits. Repeatedly replace n with the sum of its digits until one digit remains. Print that digit. For n = 0, print 0.

Constraints: 0 <= n < 10^19. The input may not fit in a 32-bit integer.$p$,
  'easy',
  '9875',
  '2',
  'Sum the digits as characters so large inputs stay exact. The digital root of 0 is 0.',
  10,
  190
FROM public.dsa_topics t
WHERE t.slug = 'maths'
ON CONFLICT (slug) DO UPDATE
SET topic_id = EXCLUDED.topic_id, title = EXCLUDED.title, prompt = EXCLUDED.prompt,
    difficulty = EXCLUDED.difficulty, sample_input = EXCLUDED.sample_input,
    sample_output = EXCLUDED.sample_output, hint = EXCLUDED.hint,
    estimated_minutes = EXCLUDED.estimated_minutes, sort_order = EXCLUDED.sort_order,
    is_active = true;

COMMENT ON TABLE public.dsa_topics IS
  'A2Z-aligned topic order with a link to the official sheet. No third-party problem content is stored.';
COMMENT ON COLUMN public.dsa_topics.a2z_step IS
  'Position in the linked Striver A2Z roadmap. Used for ordering/labels only.';
COMMENT ON TABLE public.dsa_problems IS
  'ExamMind-authored DSA practice problems. No third-party problem text is redistributed.';

NOTIFY pgrst, 'reload schema';
