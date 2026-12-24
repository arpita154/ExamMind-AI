import { supabase } from '@/lib/supabase';
import type {
  ChatMessage,
  Citation,
  Conversation,
  MessageRole,
  AnswerStatus,
  VerificationStatus,
  AnswerLength,
  KnowledgeMode,
} from '@/lib/types';

export interface ConversationWithDocs extends Conversation {
  documentIds: string[];
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  status: AnswerStatus;
  verification: VerificationStatus;
  answer_length: AnswerLength | null;
  knowledge_mode: KnowledgeMode | null;
  marks: number | null;
  is_external_knowledge: boolean;
  created_at: string;
}

interface CitationRow {
  id: string;
  message_id: string;
  document_id: string | null;
  document_name: string;
  chunk_id: string | null;
  page_number: number;
  claim: string | null;
  snippet: string | null;
  relevance_score: number;
}

function deriveTitle(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed.length > 48 ? `${trimmed.slice(0, 48)}…` : trimmed;
}

export async function loadConversations(): Promise<ConversationWithDocs[]> {
  const { data: convos, error } = await supabase
    .from('conversations')
    .select('id, title, created_at, updated_at')
    .order('updated_at', { ascending: false });

  if (error || !convos) return [];

  const convoIds = convos.map((c) => c.id);
  if (convoIds.length === 0) return [];

  const { data: links } = await supabase
    .from('conversation_documents')
    .select('conversation_id, document_id')
    .in('conversation_id', convoIds);

  const docMap = new Map<string, string[]>();
  for (const link of links ?? []) {
    const arr = docMap.get(link.conversation_id) ?? [];
    arr.push(link.document_id);
    docMap.set(link.conversation_id, arr);
  }

  const { data: msgCounts } = await supabase
    .from('messages')
    .select('conversation_id')
    .in('conversation_id', convoIds);

  const countMap = new Map<string, number>();
  for (const m of msgCounts ?? []) {
    countMap.set(m.conversation_id, (countMap.get(m.conversation_id) ?? 0) + 1);
  }

  return convos.map((c) => ({
    id: c.id,
    title: c.title,
    documentIds: docMap.get(c.id) ?? [],
    messageCount: countMap.get(c.id) ?? 0,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));
}

export async function loadConversationMessages(
  conversationId: string
): Promise<ChatMessage[]> {
  const { data: rows, error } = await supabase
    .from('messages')
    .select(
      'id, conversation_id, role, content, status, verification, answer_length, knowledge_mode, marks, is_external_knowledge, created_at'
    )
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error || !rows) return [];

  const messageIds = (rows as MessageRow[]).map((r) => r.id);
  if (messageIds.length === 0) return [];

  const { data: citRows } = await supabase
    .from('citations')
    .select(
      'id, message_id, document_id, document_name, chunk_id, page_number, claim, snippet, relevance_score'
    )
    .in('message_id', messageIds);

  const citMap = new Map<string, Citation[]>();
  for (const c of (citRows as CitationRow[]) ?? []) {
    const arr = citMap.get(c.message_id) ?? [];
    arr.push({
      id: c.id,
      documentId: c.document_id ?? '',
      documentName: c.document_name,
      chunkId: c.chunk_id ?? '',
      pageNumber: c.page_number,
      claim: c.claim ?? '',
      snippet: c.snippet ?? '',
      relevanceScore: c.relevance_score,
    });
    citMap.set(c.message_id, arr);
  }

  return (rows as MessageRow[]).map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    status: r.status,
    citations: citMap.get(r.id) ?? [],
    verification: r.verification,
    answerLength: r.answer_length ?? undefined,
    knowledgeMode: r.knowledge_mode ?? undefined,
    marks: r.marks ?? undefined,
    isExternalKnowledge: r.is_external_knowledge,
    createdAt: r.created_at,
  }));
}

export async function saveConversation(
  question: string,
  documentIds: string[],
  assistant: ChatMessage,
  conversationId?: string | null
): Promise<ConversationWithDocs | null> {
  let convo: { id: string; title: string; created_at: string; updated_at: string } | null = null;

  if (conversationId) {
    const { data } = await supabase
      .from('conversations')
      .select('id, title, created_at, updated_at')
      .eq('id', conversationId)
      .maybeSingle();
    convo = data;
  }

  if (!convo) {
    const { data: created, error: convoErr } = await supabase
      .from('conversations')
      .insert({ title: deriveTitle(question) })
      .select('id, title, created_at, updated_at')
      .single();
    if (convoErr || !created) return null;
    convo = created;
  }

  if (!convo) return null;

  const conversation = convo;
  const convoId = conversation.id;

  const uuidDocs = documentIds.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
  );
  const links = uuidDocs.map((docId) => ({
    conversation_id: convoId,
    document_id: docId,
  }));
  if (links.length > 0) {
    await supabase.from('conversation_documents').upsert(links, {
      onConflict: 'conversation_id,document_id',
    });
  }

  const userMsg = await persistMessage(convoId, {
    role: 'user',
    content: question,
    status: 'answered',
    verification: 'passed',
  });
  if (!userMsg) return null;

  const assistantMsg = await persistMessage(convoId, {
    role: 'assistant',
    content: assistant.content,
    status: assistant.status,
    verification: assistant.verification,
    answer_length: assistant.answerLength ?? null,
    knowledge_mode: assistant.knowledgeMode ?? null,
    marks: assistant.marks ?? null,
    is_external_knowledge: assistant.isExternalKnowledge ?? false,
  });
  if (!assistantMsg) return null;

  if (assistant.citations.length > 0) {
    await persistCitations(
      assistantMsg.id,
      assistant.citations,
      uuidDocs
    );
  }

  await supabase
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', convoId);

  return {
    id: convoId,
    title: conversation.title,
    documentIds: uuidDocs,
    messageCount: 2,
    createdAt: conversation.created_at,
    updatedAt: conversation.updated_at,
  };
}

async function persistMessage(
  conversationId: string,
  payload: {
    role: MessageRole;
    content: string;
    status: AnswerStatus;
    verification: VerificationStatus;
    answer_length?: AnswerLength | null;
    knowledge_mode?: KnowledgeMode | null;
    marks?: number | null;
    is_external_knowledge?: boolean;
  }
): Promise<{ id: string } | null> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      role: payload.role,
      content: payload.content,
      status: payload.status,
      verification: payload.verification,
      answer_length: payload.answer_length ?? null,
      knowledge_mode: payload.knowledge_mode ?? null,
      marks: payload.marks ?? null,
      is_external_knowledge: payload.is_external_knowledge ?? false,
    })
    .select('id')
    .single();

  if (error || !data) return null;
  return data;
}

async function persistCitations(
  messageId: string,
  citations: Citation[],
  conversationDocIds: string[]
): Promise<void> {
  const rows = citations.map((c) => {
    const docId =
      c.documentId && conversationDocIds.includes(c.documentId)
        ? c.documentId
        : conversationDocIds.length > 0
          ? conversationDocIds[0]
          : null;
    return {
      message_id: messageId,
      document_id: docId,
      document_name: c.documentName,
      chunk_id: c.chunkId || null,
      page_number: c.pageNumber,
      claim: c.claim || null,
      snippet: c.snippet || null,
      relevance_score: c.relevanceScore,
    };
  });

  if (rows.length > 0) {
    await supabase.from('citations').insert(rows);
  }
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await supabase.from('conversations').delete().eq('id', conversationId);
}
