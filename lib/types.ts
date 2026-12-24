export type DocumentStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED';

export type DocumentCategory =
  | 'TEXTBOOK'
  | 'NOTES'
  | 'PYQ'
  | 'REFERENCE'
  | 'OTHER';

export interface PdfDocument {
  id: string;
  filename: string;
  fileSize: number;
  pageCount: number;
  documentType: string;
  status: DocumentStatus;
  category: DocumentCategory;
  subject: string;
  createdAt: string;
  processedAt: string | null;
  errorMessage: string | null;
  thumbnailUrl: string | null;
}

export type ProcessingStage =
  | 'uploading'
  | 'validating'
  | 'analyzing'
  | 'extracting'
  | 'indexing'
  | 'ready'
  | 'error';

export interface ProcessingStep {
  stage: ProcessingStage;
  label: string;
  description: string;
  status: 'pending' | 'active' | 'completed' | 'error';
}

export type MessageRole = 'user' | 'assistant';

export type AnswerStatus = 'answered' | 'not_found' | 'error';

export type VerificationStatus = 'passed' | 'failed' | 'pending';

export type AnswerLength = 'short' | 'medium' | 'long';

export type KnowledgeMode = 'strict' | 'study';

export interface Citation {
  id: string;
  documentId: string;
  documentName: string;
  chunkId: string;
  pageNumber: number;
  claim: string;
  snippet: string;
  relevanceScore: number;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  status: AnswerStatus;
  citations: Citation[];
  verification: VerificationStatus;
  answerLength?: AnswerLength;
  knowledgeMode?: KnowledgeMode;
  marks?: number;
  createdAt: string;
  isTyping?: boolean;
  isExternalKnowledge?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  documentIds: string[];
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MCQOption {
  id: string;
  label: string;
  text: string;
}

export interface MCQQuestion {
  id: string;
  question: string;
  options: MCQOption[];
  correctOptionId: string;
  explanation: string;
  pageNumber: number | null;
  documentName: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
}

export interface MCQSet {
  id: string;
  title: string;
  documentIds: string[];
  questions: MCQQuestion[];
  createdAt: string;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  pageNumber: number | null;
  documentName: string;
  topic: string;
}

export interface FlashcardSet {
  id: string;
  title: string;
  documentIds: string[];
  cards: Flashcard[];
  createdAt: string;
}

export interface MockTestQuestion {
  id: string;
  question: string;
  type: 'mcq' | 'short' | 'long';
  options?: MCQOption[];
  correctOptionId?: string;
  modelAnswer?: string;
  marks: number;
  pageNumber: number;
  documentName: string;
  topic: string;
}

export interface MockTest {
  id: string;
  title: string;
  documentIds: string[];
  questions: MockTestQuestion[];
  durationMinutes: number;
  totalMarks: number;
  createdAt: string;
}

export interface TestResult {
  testId: string;
  answers: Record<string, string>;
  score: number;
  totalMarks: number;
  questionResults: {
    questionId: string;
    correct: boolean;
    userAnswer: string;
    correctAnswer: string;
    explanation: string;
  }[];
}

export type TopicImportance = 'high' | 'medium' | 'low';

export interface Subtopic {
  id: string;
  name: string;
  importance: TopicImportance;
  pageCount: number;
}

export interface TopicNode {
  id: string;
  name: string;
  importance: TopicImportance;
  pageRange: string;
  coverage: number;
  pyqFrequency: number;
  conceptDepth: number;
  subtopics: Subtopic[];
  questionPatterns: string[];
}

export interface TopicMap {
  documentId: string;
  documentName: string;
  subject: string;
  totalChapters: number;
  totalTopics: number;
  totalSubtopics: number;
  topics: TopicNode[];
  formulasCount: number;
  definitionsCount: number;
}

export type QuestionPatternType =
  | 'definition'
  | 'explain'
  | 'compare'
  | 'diagram'
  | 'numerical'
  | 'scenario'
  | 'application'
  | 'advantages'
  | 'differentiate'
  | 'case-study';

export interface QuestionVariation {
  id: string;
  pattern: QuestionPatternType;
  patternLabel: string;
  question: string;
  marks: number;
  modelAnswer: string;
  answerStructure: string[];
  pageNumber: number;
  documentName: string;
}

export interface WrittenQuestion {
  id: string;
  marks: number;
  question: string;
  topic: string;
  modelAnswer: string;
  answerStructure: string[];
  suggestedLength: string;
  pageNumber: number;
  documentName: string;
}

export interface FormulaEntry {
  id: string;
  formula: string;
  name: string;
  subject: string;
  topic: string;
  explanation: string;
  pageNumber: number;
  documentName: string;
}

export interface DefinitionEntry {
  id: string;
  term: string;
  definition: string;
  subject: string;
  topic: string;
  pageNumber: number;
  documentName: string;
}

export interface FormulaBank {
  formulas: FormulaEntry[];
  definitions: DefinitionEntry[];
}

export interface TopicPerformance {
  topic: string;
  totalAttempts: number;
  correctCount: number;
  accuracy: number;
  status: 'strong' | 'moderate' | 'weak';
}

export interface PerformanceData {
  totalQuestionsAttempted: number;
  totalCorrect: number;
  overallAccuracy: number;
  mcqAccuracy: number;
  writtenAvgScore: number;
  writtenAttempts: number;
  mockTestsTaken: number;
  topicPerformance: TopicPerformance[];
  recentActivity: {
    date: string;
    type: string;
    score: string;
  }[];
}

export type NoteType =
  | 'remember'
  | 'exam_alert'
  | 'common_mistake'
  | 'formula'
  | 'definition'
  | 'difference'
  | 'shortcut'
  | 'revision';

export interface SmartNote {
  id: string;
  type: NoteType;
  title: string;
  content: string;
  topic: string;
  pageNumber: number;
  documentName: string;
  chapter: string;
}

export interface SmartNoteSet {
  documentId: string;
  documentName: string;
  notes: SmartNote[];
}

export interface VideoSearchLink {
  id: string;
  title: string;
  platform: string;
  description: string;
  url: string;
}

export interface VideoSearchResult {
  topic: string;
  links: VideoSearchLink[];
}

export interface TopicIntelligence {
  topicName: string;
  chapter: string;
  importance: TopicImportance;
  /** Real accuracy from the user's MCQ attempts on this topic; null = not attempted yet. */
  mastery: number | null;
  masteryAttempts: number;
  description: string;
  keyConcepts: string[];
  formulas: { formula: string; name: string; pageNumber: number }[];
  definitions: { term: string; definition: string; pageNumber: number }[];
  smartNotes: SmartNote[];
  flashcards: { front: string; back: string }[];
  writtenQuestions: { marks: number; question: string }[];
}
