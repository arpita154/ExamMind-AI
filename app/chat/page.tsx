'use client';

import { Suspense, useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Send,
  FileText,
  PanelRightOpen,
  PanelRightClose,
  Loader2,
  FileSearch,
  CheckCircle2,
  Zap,
  BookOpen,
  FileSearch as FileSearchIcon,
  Brain,
  Ban,
  History,
  Plus,
  Trash2,
  MessageSquare,
  X,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { ChatMessage } from '@/components/ChatMessage';
import { SourcePanel } from '@/components/SourcePanel';
import { PdfViewer } from '@/components/PdfViewer';
import { StatusBadge } from '@/components/StatusBadge';
import { PixelSticker } from '@/components/PixelSticker';
import { STICKY_TONES, StickyNote, stickyNoteClass } from '@/components/StickyNote';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { askQuestionStreaming, getDocuments } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { useAiPreferences } from '@/lib/ai-preferences';
import {
  loadConversations,
  loadConversationMessages,
  saveConversation,
  deleteConversation,
  type ConversationWithDocs,
} from '@/lib/chat-store';
import type { ChatMessage as ChatMessageType, Citation as CitationType, PdfDocument, AnswerLength, KnowledgeMode } from '@/lib/types';

const suggestedQuestions = [
  'State Newton\'s Second Law of Motion',
  'What is the formula for escape velocity?',
  'Explain the SN2 reaction mechanism',
  'State Markovnikov\'s rule with an example',
  'Who founded the company?',
];

const lengthOptions: { value: AnswerLength; label: string; icon: typeof Zap; marks: string }[] = [
  { value: 'short', label: 'Short', icon: Zap, marks: '2 marks' },
  { value: 'medium', label: 'Medium', icon: BookOpen, marks: '4 marks' },
  { value: 'long', label: 'Long', icon: FileSearchIcon, marks: '8 marks' },
];

function formatConversationDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;
  return d.toLocaleDateString();
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-background">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      }
    >
      <ChatPageContent />
    </Suspense>
  );
}

function ChatPageContent() {
  const { user } = useAuth();
  const { prefs } = useAiPreferences(user?.id);
  const searchParams = useSearchParams();
  const docParam = searchParams.get('doc');

  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [activeCitations, setActiveCitations] = useState<CitationType[]>([]);
  const [showSourcePanel, setShowSourcePanel] = useState(false);
  const [viewerCitation, setViewerCitation] = useState<CitationType | null>(null);
  const [answerLength, setAnswerLength] = useState<AnswerLength>('medium');
  const [knowledgeMode, setKnowledgeMode] = useState<KnowledgeMode>('strict');
  const [conversations, setConversations] = useState<ConversationWithDocs[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'history' | 'materials'>('materials');
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getDocuments().then((docs) => {
      const completed = docs.filter((d) => d.status === 'COMPLETED');
      setDocuments(completed);
      if (docParam && completed.some((d) => d.id === docParam)) {
        setSelectedDocIds([docParam]);
      } else if (completed.length > 0) {
        setSelectedDocIds([completed[0].id]);
      }
    });
  }, [docParam]);

  useEffect(() => {
    loadConversations().then((convs) => {
      setConversations(convs);
      setLoadingHistory(false);
    });
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSelectConversation = useCallback(
    async (conversationId: string) => {
      setActiveConversationId(conversationId);
      setMessages([]);
      setActiveCitations([]);
      setShowSourcePanel(false);
      setShowMobileHistory(false);

      const conv = conversations.find((c) => c.id === conversationId);
      if (conv && conv.documentIds.length > 0) {
        setSelectedDocIds(conv.documentIds);
      }

      const msgs = await loadConversationMessages(conversationId);
      setMessages(msgs);

      const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
      if (lastAssistant?.citations.length) {
        setActiveCitations(lastAssistant.citations);
        setShowSourcePanel(true);
      }
    },
    [conversations]
  );

  const handleNewChat = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
    setActiveCitations([]);
    setShowSourcePanel(false);
    setShowMobileHistory(false);
    inputRef.current?.focus();
  }, []);

  const handleDeleteConversation = useCallback(
    async (conversationId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      await deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        handleNewChat();
      }
    },
    [activeConversationId, handleNewChat]
  );

  const handleSend = useCallback(
    async (questionText?: string, retryIndex?: number) => {
      const question = (questionText ?? input).trim();
      if (!question || isAsking || selectedDocIds.length === 0) return;

      setInput('');
      if (inputRef.current) {
        inputRef.current.style.height = 'auto';
      }

      const userMsg: ChatMessageType = {
        id: `msg-${Date.now()}`,
        role: 'user',
        content: question,
        status: 'answered',
        citations: [],
        verification: 'pending',
        createdAt: new Date().toISOString(),
      };

      const typingMsg: ChatMessageType = {
        id: `msg-typing-${Date.now()}`,
        role: 'assistant',
        content: '',
        status: 'answered',
        citations: [],
        verification: 'pending',
        createdAt: new Date().toISOString(),
        isTyping: true,
      };

      // A retry replaces the failed exchange instead of stacking duplicates.
      const kept =
        retryIndex !== undefined
          ? messages.slice(0, Math.max(0, retryIndex - 1))
          : messages;
      setMessages([...kept, userMsg, typingMsg]);
      setIsAsking(true);

      try {
        let streamed = '';
        const response = await askQuestionStreaming(
          question,
          selectedDocIds,
          answerLength,
          knowledgeMode,
          (delta) => {
            streamed += delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === typingMsg.id ? { ...m, content: streamed, isTyping: false } : m
              )
            );
          },
          { style: prefs.style, language: prefs.responseLanguage, tutorName: prefs.tutorName }
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === typingMsg.id ? response : m))
        );

        if (response.citations.length > 0) {
          setActiveCitations(response.citations);
          setShowSourcePanel(true);
        }

        const saved = await saveConversation(
          question,
          selectedDocIds,
          response,
          activeConversationId
        );
        if (saved) {
          setActiveConversationId(saved.id);
          setConversations((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === typingMsg.id
              ? {
                  ...m,
                  isTyping: false,
                  content: 'Something went wrong. Please try again.',
                  status: 'error',
                  verification: 'failed',
                }
              : m
          )
        );
      } finally {
        setIsAsking(false);
      }
    },
    [input, isAsking, selectedDocIds, answerLength, knowledgeMode, activeConversationId, prefs.style, prefs.responseLanguage, prefs.tutorName, messages]
  );

  const handleRetryMessage = useCallback(
    (index: number) => {
      for (let i = index - 1; i >= 0; i -= 1) {
        if (messages[i]?.role === 'user') {
          void handleSend(messages[i].content, index);
          return;
        }
      }
    },
    [handleSend, messages]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

  useEffect(() => {
    if (!showSourcePanel && !showMobileHistory) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSourcePanel(false);
        setShowMobileHistory(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSourcePanel, showMobileHistory]);

  const toggleDocument = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const handleCitationClick = (citation: CitationType) => {
    setViewerCitation(citation);
  };

  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d.id));
  const hasMessages = messages.length > 0;

  const renderConversationItems = () => {
    if (loadingHistory) {
      return (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (conversations.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <MessageSquare className="mb-2 h-8 w-8 text-muted-foreground/40" />
          <p className="text-xs font-medium text-muted-foreground">No conversations yet</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground/70">
            Ask a question to start
          </p>
        </div>
      );
    }
    return conversations.map((conv) => {
      const isActive = activeConversationId === conv.id;
      return (
        <div
          key={conv.id}
          role="button"
          tabIndex={0}
          aria-current={isActive ? 'true' : undefined}
          onClick={() => handleSelectConversation(conv.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleSelectConversation(conv.id);
            }
          }}
          className={cn(
            'group flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isActive
              ? 'border-primary/40 bg-primary/5'
              : 'border-border/40 hover:border-border hover:bg-muted/50'
          )}
        >
          <div
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors',
              isActive ? 'bg-primary/15' : 'bg-muted'
            )}
          >
            <MessageSquare
              className={cn(
                'h-3.5 w-3.5 transition-colors',
                isActive ? 'text-primary' : 'text-muted-foreground'
              )}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                'truncate text-xs font-semibold',
                isActive ? 'text-foreground' : 'text-foreground/80'
              )}
            >
              {conv.title}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {conv.messageCount} {conv.messageCount === 1 ? 'message' : 'messages'} •{' '}
              {formatConversationDate(conv.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => handleDeleteConversation(conv.id, e)}
            className="shrink-0 rounded-md p-1 text-muted-foreground/50 opacity-100 transition-all hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100"
            aria-label={`Delete conversation: ${conv.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    });
  };

  return (
    <div className="flex h-screen flex-col bg-background">
      <Navbar />

      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar — History / Document selector */}
        <aside className="hidden w-64 shrink-0 border-r border-border bg-card/50 lg:flex lg:flex-col">
          {/* Tab toggle */}
          <div className="border-b border-border p-3">
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              <button
                onClick={() => setSidebarTab('history')}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all',
                  sidebarTab === 'history'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <History className="h-3.5 w-3.5" />
                History
                {conversations.length > 0 && (
                  <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-bold text-primary">
                    {conversations.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setSidebarTab('materials')}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all',
                  sidebarTab === 'materials'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <FileText className="h-3.5 w-3.5" />
                Materials
              </button>
            </div>
          </div>

          {sidebarTab === 'history' ? (
            <>
              <div className="border-b border-border p-3">
                <Button
                  onClick={handleNewChat}
                  variant="outline"
                  size="sm"
                  className="w-full gap-2"
                >
                  <Plus className="h-4 w-4" />
                  New Chat
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="space-y-1.5 p-3">{renderConversationItems()}</div>
              </ScrollArea>
            </>
          ) : (
            <>
              <ScrollArea className="flex-1">
                <div className="space-y-2 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Select PDFs to search across
                  </p>
                  {documents.length === 0 && (
                    <div className="rounded-lg border border-dashed border-foreground/15 px-3 py-4 text-center">
                      <p className="text-xs font-medium text-muted-foreground">No ready materials yet</p>
                      <Link
                        href="/documents"
                        className="mt-1.5 inline-block text-xs font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        Upload a PDF →
                      </Link>
                    </div>
                  )}
                  {documents.map((doc) => {
                    const isSelected = selectedDocIds.includes(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => toggleDocument(doc.id)}
                        aria-pressed={isSelected}
                        className={cn(
                          'group flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isSelected
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-border/60 hover:border-border hover:bg-muted/50'
                        )}
                      >
                        <div
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors',
                            isSelected ? 'bg-primary/15' : 'bg-muted'
                          )}
                        >
                          <FileText
                            className={cn(
                              'h-5 w-5 transition-colors',
                              isSelected ? 'text-primary' : 'text-muted-foreground'
                            )}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{doc.filename}</p>
                          <p className="mt-0.5 text-[10px] text-muted-foreground">
                            {doc.pageCount} pages • {doc.subject}
                          </p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>

              {/* Knowledge mode */}
              <div className="border-t border-border p-3">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Knowledge Mode
                </p>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setKnowledgeMode('strict')}
                    aria-pressed={knowledgeMode === 'strict'}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg border p-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      knowledgeMode === 'strict'
                        ? 'border-success/40 bg-success/5'
                        : 'border-border/60 hover:bg-muted/50'
                    )}
                  >
                    <Ban className={cn('h-4 w-4 shrink-0', knowledgeMode === 'strict' ? 'text-success' : 'text-muted-foreground')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">Strict PDF</p>
                      <p className="text-[10px] text-muted-foreground">Only your material</p>
                    </div>
                    {knowledgeMode === 'strict' && <CheckCircle2 className="h-3.5 w-3.5 text-success" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKnowledgeMode('study')}
                    aria-pressed={knowledgeMode === 'study'}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg border p-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      knowledgeMode === 'study'
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border/60 hover:bg-muted/50'
                    )}
                  >
                    <Brain className={cn('h-4 w-4 shrink-0', knowledgeMode === 'study' ? 'text-primary' : 'text-muted-foreground')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">Study Mode</p>
                      <p className="text-[10px] text-muted-foreground">PDF + marked extras</p>
                    </div>
                    {knowledgeMode === 'study' && <CheckCircle2 className="h-3.5 w-3.5 text-primary" />}
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>

        {/* Main chat area */}
        <main className="flex flex-1 flex-col overflow-hidden">
          {/* Chat header with answer length selector */}
          <div className="flex flex-col gap-2.5 border-b-2 border-foreground/10 bg-card/40 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="moon-tile flex h-9 w-9 shrink-0 rotate-[-3deg] items-center justify-center rounded-lg border-2 border-foreground/20 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.3)]">
                  <PixelSticker art="notebook" size={22} />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-semibold leading-tight">
                    {activeConversationId ? 'Conversation' : 'Ask AI'}
                  </h2>
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <span>
                      {selectedDocs.length} {selectedDocs.length === 1 ? 'document' : 'documents'} selected
                    </span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                        knowledgeMode === 'strict'
                          ? 'bg-success/10 text-success'
                          : 'bg-primary/10 text-primary'
                      )}
                    >
                      {knowledgeMode === 'strict' ? 'Strict PDF' : 'Study mode'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowMobileHistory(true)}
                  className="gap-1.5 lg:hidden"
                  aria-label="Open chat history"
                  aria-expanded={showMobileHistory}
                >
                  <History className="h-4 w-4" />
                  <span className="hidden sm:inline">History</span>
                </Button>
                {activeCitations.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowSourcePanel((prev) => !prev)}
                    className="gap-1.5"
                    aria-expanded={showSourcePanel}
                  >
                    {showSourcePanel ? (
                      <PanelRightClose className="h-4 w-4" />
                    ) : (
                      <PanelRightOpen className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">Sources</span>
                    <span className="rounded-full bg-primary/15 px-1.5 text-xs font-bold text-primary">
                      {activeCitations.length}
                    </span>
                  </Button>
                )}
              </div>
            </div>

            {/* Answer length selector */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Answer format
              </span>
              <div
                role="group"
                aria-label="Answer format"
                className="flex gap-1 rounded-lg border border-foreground/10 bg-muted/70 p-1"
              >
                {lengthOptions.map((opt) => {
                  const Icon = opt.icon;
                  const isActive = answerLength === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAnswerLength(opt.value)}
                      aria-pressed={isActive}
                      className={cn(
                        'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'bg-background text-foreground shadow-sm ring-1 ring-foreground/10'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="h-3 w-3" />
                      {opt.label}
                      <span className="hidden text-[10px] text-muted-foreground sm:inline">({opt.marks})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mobile materials strip — the sidebar is desktop-only */}
          <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-4 py-2 lg:hidden">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Material
            </span>
            {documents.length === 0 ? (
              <Link href="/documents" className="shrink-0 text-xs font-semibold text-primary underline-offset-2 hover:underline">
                Upload a PDF →
              </Link>
            ) : (
              documents.map((doc) => {
                const isSelected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDocument(doc.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border bg-card text-muted-foreground'
                    )}
                  >
                    <FileText className="h-3 w-3" />
                    <span className="max-w-[130px] truncate">{doc.filename}</span>
                    {isSelected && <CheckCircle2 className="h-3 w-3" />}
                  </button>
                );
              })
            )}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            {!hasMessages ? (
              <div className="flex min-h-full items-center justify-center px-3 py-6 sm:px-4 sm:py-8">
                <div className="w-full max-w-2xl">
                  <div className="notebook-page binder-holes page-curl relative rounded-2xl border-2 border-foreground/10 px-4 py-6 pl-11 shadow-[4px_5px_0_0_hsl(var(--foreground)/0.1)] sm:px-8 sm:py-8 sm:pl-16">
                    <div aria-hidden="true" className="pointer-events-none absolute -left-3 -top-5 z-10 hidden w-36 md:block">
                      <StickyNote tone="yellow" tilt="left-lg" lift={false} pin className="px-3 pb-4 pt-5 text-center">
                        <p className="font-hand text-[15px] leading-tight">2 marks → short</p>
                        <p className="font-hand text-[15px] leading-tight">4 → medium</p>
                        <p className="font-hand text-[15px] leading-tight">8 → long</p>
                      </StickyNote>
                    </div>
                    <div className="mb-5 text-center">
                      <div className="mx-auto mb-3 flex w-fit items-center gap-1.5 rounded-xl border-2 border-foreground/10 bg-card/90 px-2.5 py-1.5 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.08)]">
                        <PixelSticker art="notebook" size={24} />
                        <PixelSticker art="pencil" size={24} />
                        <PixelSticker art="clock" size={24} />
                      </div>
                      <p className="font-hand text-lg leading-none text-primary">your notes, explained.</p>
                      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                        Ask a question about your study material
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                        Answers are grounded in your PDFs with page citations. Pick an exam-style answer format above.
                      </p>
                    </div>

                    {selectedDocs.length > 0 ? (
                      <>
                        <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
                          {selectedDocs.map((doc) => (
                            <div
                              key={doc.id}
                              className="flex items-center gap-2 rounded-lg border border-foreground/10 bg-card px-2.5 py-1.5 shadow-[1px_1px_0_0_hsl(var(--foreground)/0.06)]"
                            >
                              <FileText className="h-3.5 w-3.5 text-primary" />
                              <span className="max-w-[160px] truncate text-xs font-medium">
                                {doc.filename}
                              </span>
                              <StatusBadge status={doc.status} />
                            </div>
                          ))}
                        </div>

                        <p className="mb-2.5 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          Try asking
                        </p>
                        <div className="grid items-start gap-3 sm:grid-cols-2">
                          {suggestedQuestions.map((q, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => void handleSend(q)}
                              disabled={isAsking}
                              aria-label={`Ask: ${q}`}
                              className={cn(
                                stickyNoteClass({
                                  tone: STICKY_TONES[i % STICKY_TONES.length],
                                  tilt: i % 2 === 0 ? 'left' : 'right',
                                }),
                                'group flex w-full items-center gap-3 p-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60 animate-slide-up'
                              )}
                              style={{ animationDelay: `${i * 60}ms` }}
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[hsl(var(--note-ink)/0.08)] transition-transform group-hover:scale-110">
                                <FileSearch className="h-4 w-4 text-[hsl(var(--note-ink))]" />
                              </span>
                              <span className="font-medium leading-snug text-[hsl(var(--note-ink)/0.85)]">
                                {q}
                              </span>
                            </button>
                          ))}
                        </div>
                        <p className="mt-5 text-center text-xs text-muted-foreground">
                          The last question is not in the study material — the AI will say &ldquo;not found&rdquo; instead of guessing.
                        </p>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-foreground/15 bg-card/80 px-4 py-8 text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-muted">
                          <FileText className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <p className="text-sm font-semibold">No documents selected</p>
                        <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                          Upload study material from the Materials page, or pick a PDF in the sidebar, to start asking questions.
                        </p>
                        <Link href="/documents" className="mt-3">
                          <Button size="sm" variant="outline" className="gap-1.5">
                            <FileText className="h-3.5 w-3.5" />
                            Open Materials
                          </Button>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="log"
                aria-label="Conversation"
                className="mx-auto max-w-3xl space-y-6 px-3 py-5 sm:px-4 sm:py-6"
              >
                {messages.map((msg, index) => (
                  <ChatMessage
                    key={msg.id}
                    message={msg}
                    onCitationClick={handleCitationClick}
                    onRetry={
                      msg.role === 'assistant' && msg.status === 'error'
                        ? () => handleRetryMessage(index)
                        : undefined
                    }
                  />
                ))}
                <div aria-live="polite" className="sr-only">
                  {isAsking ? 'Generating an answer from your material' : ''}
                </div>
              </div>
            )}
          </div>

          {/* Input area */}
          <div className="border-t-2 border-foreground/10 bg-card/60 p-3 sm:p-4">
            <div className="mx-auto max-w-3xl">
              {selectedDocIds.length === 0 && (
                <p role="status" className="mb-2 text-center text-xs font-medium text-warning">
                  Select at least one document to ask a question
                </p>
              )}
              <div className="rounded-2xl border-2 border-foreground/15 bg-card p-2 shadow-[3px_3px_0_0_hsl(var(--foreground)/0.08)] transition-all focus-within:border-primary/45 focus-within:ring-2 focus-within:ring-primary/10">
                <div className="flex items-end gap-2">
                  <label htmlFor="chat-question" className="sr-only">
                    Ask a question about your study material
                  </label>
                  <textarea
                    id="chat-question"
                    ref={inputRef}
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      selectedDocIds.length === 0
                        ? 'Select a document first…'
                        : 'Ask a question about your study material…'
                    }
                    rows={1}
                    className="max-h-32 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isAsking}
                  />
                  <Button
                    size="icon"
                    onClick={() => void handleSend()}
                    disabled={!input.trim() || isAsking || selectedDocIds.length === 0}
                    aria-label={isAsking ? 'Generating answer' : 'Send question'}
                    className="h-9 w-9 shrink-0"
                  >
                    {isAsking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-2 px-2 pb-0.5 pt-1 text-[10px] text-muted-foreground">
                  <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
                  <span className="sm:hidden">Tap send to ask</span>
                  <span className="truncate">
                    {selectedDocs.length === 0
                      ? 'No material selected'
                      : `Searching ${selectedDocs.length} ${selectedDocs.length === 1 ? 'PDF' : 'PDFs'}`}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-center text-[11px] leading-snug text-muted-foreground">
                {knowledgeMode === 'strict'
                  ? 'Answers come only from your material. Unsupported questions get an explicit abstention.'
                  : 'Answers start from your material and clearly mark any supplementary knowledge.'}
              </p>
            </div>
          </div>
        </main>

        {/* Right — Source panel */}
        {showSourcePanel && activeCitations.length > 0 && (
          <>
            <aside className="hidden w-80 shrink-0 border-l-2 border-foreground/10 p-3 xl:block animate-slide-down">
              <SourcePanel
                citations={activeCitations}
                onClose={() => setShowSourcePanel(false)}
                onCitationClick={handleCitationClick}
              />
            </aside>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Cited pages"
              className="fixed inset-0 z-[70] flex justify-end bg-foreground/35 p-3 backdrop-blur-sm xl:hidden"
              onClick={() => setShowSourcePanel(false)}
            >
              <div
                className="h-full w-full max-w-sm animate-slide-down"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mb-2 flex justify-end xl:hidden">
                  <button
                    type="button"
                    onClick={() => setShowSourcePanel(false)}
                    aria-label="Close cited pages"
                    className="inline-flex items-center gap-1 rounded-full border-2 border-foreground/15 bg-card px-2.5 py-1 text-xs font-semibold shadow-sm"
                  >
                    <X className="h-3.5 w-3.5" />
                    Close
                  </button>
                </div>
                <div className="h-[calc(100%-2.5rem)]">
                  <SourcePanel
                    citations={activeCitations}
                    onClose={() => setShowSourcePanel(false)}
                    onCitationClick={handleCitationClick}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Mobile history drawer */}
        {showMobileHistory && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chat history"
            className="fixed inset-0 z-[70] flex bg-foreground/35 backdrop-blur-sm lg:hidden"
            onClick={() => setShowMobileHistory(false)}
          >
            <aside
              className="flex h-full w-full max-w-xs flex-col border-r-2 border-foreground/10 bg-card shadow-xl animate-slide-up"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b-2 border-foreground/10 bg-muted/30 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-primary/20 bg-primary/10">
                    <History className="h-4 w-4 text-primary" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold leading-tight">History</h3>
                    <p className="text-[10px] text-muted-foreground">
                      {conversations.length}{' '}
                      {conversations.length === 1 ? 'conversation' : 'conversations'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileHistory(false)}
                  aria-label="Close chat history"
                  className="rounded-lg border-2 border-foreground/10 bg-card p-1.5 text-foreground transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="border-b border-border p-3">
                <Button
                  onClick={handleNewChat}
                  variant="outline"
                  size="sm"
                  className="w-full gap-2"
                >
                  <Plus className="h-4 w-4" />
                  New Chat
                </Button>
              </div>
              <ScrollArea className="flex-1">
                <div className="space-y-1.5 p-3">{renderConversationItems()}</div>
              </ScrollArea>
            </aside>
          </div>
        )}
      </div>

      <PdfViewer citation={viewerCitation} onClose={() => setViewerCitation(null)} />
    </div>
  );
}
