import { supabase } from './supabase';
import type {
  AnswerLength,
  ChatMessage,
  FlashcardSet,
  KnowledgeMode,
  MCQSet,
  MockTest,
  WrittenQuestion,
} from './types';

async function authHeader(): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in first.');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const headers = await authHeader();
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((payload as { error?: string }).error || 'Request failed');
  }
  return payload as T;
}

export function askFromDocuments(
  question: string,
  documentIds: string[],
  answerLength: AnswerLength,
  knowledgeMode: KnowledgeMode
) {
  return postJson<ChatMessage>('/api/ask', {
    question,
    documentIds,
    answerLength,
    knowledgeMode,
  });
}

/**
 * Streaming variant of askFromDocuments: tokens arrive via onToken as they
 * are generated (first output in ~1s), and the promise resolves with the
 * final message (citations, marks, status) once generation completes.
 */
export async function streamAskFromDocuments(
  question: string,
  documentIds: string[],
  answerLength: AnswerLength,
  knowledgeMode: KnowledgeMode,
  onToken: (delta: string) => void,
  options?: { style?: string; language?: string; tutorName?: string }
): Promise<ChatMessage> {
  const headers = await authHeader();
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { ...(headers as Record<string, string>) },
    body: JSON.stringify({ question, documentIds, answerLength, knowledgeMode, stream: true, ...options }),
  });
  if (!res.ok || !res.body) {
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || 'Request failed');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalMessage: ChatMessage | null = null;
  let streamError: string | null = null;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const event = JSON.parse(trimmed) as
        | { type: 'token'; text: string }
        | { type: 'done'; message: ChatMessage }
        | { type: 'error'; error: string; message?: ChatMessage };
      if (event.type === 'token') onToken(event.text);
      else if (event.type === 'done') finalMessage = event.message;
      else if (event.type === 'error') {
        streamError = event.error;
        if (event.message) finalMessage = event.message;
      }
    } catch {
      // Ignore malformed keep-alive lines.
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) handleLine(line);
  }
  handleLine(buffer);

  if (finalMessage) return finalMessage;
  throw new Error(streamError || 'The AI stream ended unexpectedly.');
}

export type GenerateKind =
  | 'mcq'
  | 'flashcards'
  | 'mock'
  | 'written'
  | 'formulas'
  | 'pyq'
  | 'viva'
  | 'smartnotes'
  | 'topicmap'
  | 'questionvariations'
  | 'topicintelligence';

export function generateFromDocuments<T = unknown>(
  kind: GenerateKind,
  documentIds: string[],
  extra?: Record<string, unknown>
): Promise<T> {
  return postJson<T>('/api/generate', { kind, documentIds, ...extra });
}

export interface LibraryAssistantResource {
  id: string;
  title: string;
  description: string;
  url: string;
  type: string;
  subject: string;
  author: string | null;
  tags: string[];
  categoryName: string | null;
}

export interface LibraryAssistantResponse {
  answer: string;
  recommendations: { resource: LibraryAssistantResource; reason: string }[];
  catalogSize: number;
}

export function askLibraryAssistant(question: string) {
  return postJson<LibraryAssistantResponse>('/api/library/assistant', { question });
}

export function askDsaMentor(problemId: string, question: string, code: string) {
  return postJson<{ feedback: string }>('/api/dsa/mentor', {
    problemId,
    question,
    code,
  });
}

export function gradeAnswer(question: string, modelAnswer: string, studentAnswer: string, marks: number) {
  return postJson<{ score: number; feedback: string; maxMarks: number }>('/api/grade', {
    question,
    modelAnswer,
    studentAnswer,
    marks,
  });
}

export interface LearnTopic {
  title: string;
  summary: string;
  importance: 'high' | 'medium';
  pageNumbers: number[];
}

export interface LearnQA {
  topic: string;
  marks: 2 | 4 | 8;
  question: string;
  answer: string;
  citations: import('./types').Citation[];
}

/** Asks the AI to analyse the document(s) and list the topics inside them. */
export function analyzeDocumentTopics(documentIds: string[]) {
  return postJson<{ topics: LearnTopic[] }>('/api/learn', { mode: 'topics', documentIds });
}

/** Generates one marks-wise question + model answer for a topic. */
export function generateTopicQuestion(
  documentIds: string[],
  topic: string,
  marks: 2 | 4 | 8,
  options?: { style?: string; language?: string; tutorName?: string }
) {
  return postJson<LearnQA>('/api/learn', { mode: 'qa', documentIds, topic, marks, ...options });
}

export type AiToolKind =
  | 'magic-todo'
  | 'formalizer'
  | 'judge'
  | 'estimator'
  | 'compiler'
  | 'professor'
  | 'consultant'
  | 'chef';

/** Runs one small single-purpose AI tool over the caller's own text. */
export function runAiTool(
  tool: AiToolKind,
  input: string,
  options?: { tone?: string; spiciness?: number }
) {
  return postJson<{ tool: AiToolKind; result: string }>('/api/tools', {
    tool,
    input,
    tone: options?.tone,
    spiciness: options?.spiciness,
  });
}

/** Shared NDJSON streaming reader: calls onEvent for each parsed event. */
async function postStreamEvents(
  path: string,
  body: unknown,
  onEvent: (event: Record<string, unknown>) => void
): Promise<void> {
  const headers = await authHeader();
  const res = await fetch(path, {
    method: 'POST',
    headers: { ...(headers as Record<string, string>) },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || 'Request failed');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onEvent(JSON.parse(trimmed) as Record<string, unknown>);
    } catch {
      // Ignore malformed keep-alive lines.
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) handleLine(line);
  }
  handleLine(buffer);
}

/** Streaming Learn Q&A: question event first, answer tokens after. */
export async function streamGenerateTopicQuestion(
  documentIds: string[],
  topic: string,
  marks: 2 | 4 | 8,
  options: { style?: string; language?: string; tutorName?: string },
  callbacks: { onQuestion: (question: string) => void; onToken: (delta: string) => void }
): Promise<LearnQA> {
  let finalQa: LearnQA | null = null;
  let streamError: string | null = null;
  await postStreamEvents(
    '/api/learn',
    { mode: 'qa', documentIds, topic, marks, stream: true, ...options },
    (event) => {
      if (event.type === 'question' && typeof event.question === 'string') {
        callbacks.onQuestion(event.question);
      } else if (event.type === 'token' && typeof event.text === 'string') {
        callbacks.onToken(event.text);
      } else if (event.type === 'done' && event.qa) {
        finalQa = event.qa as LearnQA;
      } else if (event.type === 'error') {
        streamError = typeof event.error === 'string' ? event.error : 'AI request failed';
      }
    }
  );
  if (finalQa) return finalQa;
  throw new Error(streamError || 'The AI stream ended unexpectedly.');
}

/** Streaming AI tool run: tokens arrive via onToken; resolves with full text. */
export async function streamRunAiTool(
  tool: AiToolKind,
  input: string,
  options: { tone?: string; spiciness?: number; language?: string },
  onToken: (delta: string) => void
): Promise<string> {
  let finalResult: string | null = null;
  let streamError: string | null = null;
  await postStreamEvents(
    '/api/tools',
    { tool, input, tone: options.tone, spiciness: options.spiciness, language: options.language, stream: true },
    (event) => {
      if (event.type === 'token' && typeof event.text === 'string') {
        onToken(event.text);
      } else if (event.type === 'done' && typeof event.result === 'string') {
        finalResult = event.result;
      } else if (event.type === 'error') {
        streamError = typeof event.error === 'string' ? event.error : 'The tool failed.';
      }
    }
  );
  if (finalResult !== null) return finalResult;
  throw new Error(streamError || 'The tool stream ended unexpectedly.');
}

export type { MCQSet, FlashcardSet, MockTest, WrittenQuestion };
