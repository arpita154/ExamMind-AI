'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Globe,
  Loader2,
  Lock,
  MessageSquarePlus,
  Mic,
  Radio,
  Send,
  Sparkles,
  Square,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { SUPPORTED_LOCALES, useLocale, type AppLocale } from '@/lib/i18n';
import { useAiPreferences } from '@/lib/ai-preferences';
import { speakWithPrefs } from '@/lib/voice';
import { useWhisperVoice } from '@/lib/use-whisper-voice';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { cn } from '@/lib/utils';
import { getDocuments } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { PdfDocument } from '@/lib/types';
import {
  createTutorRoom,
  fetchRoomMessages,
  listTutorRooms,
  postRoomMessage,
  saveLocalAiMessage,
  subscribeToRoomMessages,
  type RoomStorageMode,
  type RoomVisibility,
  type TutorRoom,
  type TutorRoomMessage,
} from '@/lib/tutor-room-store';

function displayName(email: string | undefined): string {
  if (!email) return 'Learner';
  const name = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
  if (!name) return 'Learner';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
    .slice(0, 40);
}

/** Strip markdown syntax so the browser voice reads the answer naturally. */
function plainTextForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function TutorBroadcastPage() {
  const { user, loading: authLoading } = useAuth();
  const { locale, setLocale } = useLocale();
  const { prefs } = useAiPreferences(user?.id);
  const router = useRouter();

  const [rooms, setRooms] = useState<TutorRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [storage, setStorage] = useState<RoomStorageMode>('cloud');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [docs, setDocs] = useState<PdfDocument[]>([]);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [docId, setDocId] = useState('');
  const [creating, setCreating] = useState(false);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TutorRoomMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const baseDraftRef = useRef('');
  const autoSpeakRef = useRef(true);
  const speakRef = useRef<(text: string) => void>(() => undefined);
  const lastSpokenRef = useRef<{ text: string; at: number } | null>(null);

  const {
    listening,
    transcribing,
    start: startVoiceRecording,
    stop: stopListening,
    cancel: cancelListening,
  } = useWhisperVoice({
    locale,
    onTranscript: (text) => {
      const base = baseDraftRef.current;
      setDraft(base ? `${base} ${text}` : text);
    },
    onError: (message) => setError(message),
  });

  const startListening = useCallback(async () => {
    baseDraftRef.current = draft.trim();
    setError(null);
    await startVoiceRecording();
  }, [draft, startVoiceRecording]);

  const activeRoom = useMemo(
    () => rooms.find((room) => room.id === activeRoomId) ?? null,
    [rooms, activeRoomId]
  );
  const myName = useMemo(() => displayName(user?.email ?? undefined), [user?.email]);

  const loadRooms = useCallback(async (preferId?: string | null) => {
    setRoomsLoading(true);
    setError(null);
    try {
      const result = await listTutorRooms();
      setStorage(result.storage);
      if (result.error) {
        setError(result.error);
        setRooms([]);
      } else {
        setError(null);
        setRooms(result.rooms);
        setActiveRoomId((current) => {
          const wanted = preferId !== undefined ? preferId : current;
          if (wanted && result.rooms.some((room) => room.id === wanted)) return wanted;
          return result.rooms[0]?.id ?? null;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load study rooms');
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/signin');
      return;
    }
    if (user) {
      void loadRooms();
      getDocuments()
        .then((list) => {
          const done = list.filter((d) => d.status === 'COMPLETED');
          setDocs(done);
          if (done[0]) setDocId(done[0].id);
        })
        .catch(() => undefined);
    }
  }, [authLoading, user, router, loadRooms]);

  const appendMessage = useCallback((message: TutorRoomMessage) => {
    setMessages((current) => {
      if (current.some((m) => m.id === message.id)) return current;
      return [...current, message].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    });
  }, []);

  const speak = useCallback(
    (markdown: string, force = false) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const text = plainTextForSpeech(markdown).slice(0, 4000);
      if (!text) return;
      const now = Date.now();
      const last = lastSpokenRef.current;
      if (!force && last && last.text === text && now - last.at < 4000) return;
      lastSpokenRef.current = { text, at: now };
      speakWithPrefs(text, {
        language: locale,
        voiceGender: prefs.voiceGender,
        rate: prefs.voiceRate,
        pitch: prefs.voicePitch,
      });
    },
    [locale, prefs]
  );
  speakRef.current = speak;

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    lastSpokenRef.current = null;
  }, []);


  const toggleAutoSpeak = () => {
    const next = !autoSpeak;
    setAutoSpeak(next);
    autoSpeakRef.current = next;
    try {
      window.localStorage.setItem('exammind.broadcast-autospeak', next ? 'on' : 'off');
    } catch {
      // Ignore storage restrictions; the toggle still works for this visit.
    }
    if (!next) stopSpeaking();
  };

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('exammind.broadcast-autospeak');
      if (stored === 'off') {
        setAutoSpeak(false);
        autoSpeakRef.current = false;
      }
    } catch {
      // Ignore storage restrictions.
    }
  }, []);

  // Stop recording and speech when leaving the page or switching rooms.
  useEffect(() => {
    return () => {
      cancelListening();
      stopSpeaking();
    };
  }, [activeRoomId, cancelListening, stopSpeaking]);

  // Load messages and subscribe to live inserts for the selected room.
  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setMessagesLoading(true);
    setMessages([]);

    fetchRoomMessages(activeRoomId)
      .then((result) => {
        if (cancelled) return;
        if (result.error) setError(result.error);
        else setMessages(result.messages);
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false);
      });

    // Local rooms have no Realtime subscription; local posts are appended directly.
    const unsubscribe =
      storage === 'device'
        ? () => undefined
        : subscribeToRoomMessages(activeRoomId, (message) => {
            if (cancelled) return;
            appendMessage(message);
            if (message.authorKind === 'ai' && autoSpeakRef.current) {
              speakRef.current(message.content);
            }
          });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeRoomId, appendMessage, storage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, aiThinking]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (creating || title.trim().length < 3) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createTutorRoom({
        title,
        topic,
        visibility,
        documentIds: docId ? [docId] : [],
      });
      if (result.error || !result.room) {
        setError(result.error ?? 'Could not create the room');
        return;
      }
      if (result.storage) {
        setStorage(result.storage);
      }
      setTitle('');
      setTopic('');
      setDocId(docs[0]?.id ?? '');
      setNotice(
        visibility === 'public'
          ? `Broadcast room “${result.room.title}” is live.`
          : `1:1 room “${result.room.title}” is ready.`
      );
      setActiveRoomId(result.room.id);
      await loadRooms(result.room.id);
    } finally {
      setCreating(false);
    }
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !activeRoom || sending) return;

    setSending(true);
    setError(null);
    setDraft('');
    if (listening || transcribing) {
      cancelListening();
    }

    try {
      const posted = await postRoomMessage({
        roomId: activeRoom.id,
        authorKind: 'user',
        authorName: myName,
        content: text,
      });
      if (posted.error || !posted.message) {
        setDraft(text);
        setError(posted.error ?? 'Could not send your message');
        return;
      }
      if (posted.storage) {
        setStorage(posted.storage);
      }
      appendMessage(posted.message);

      const localMode = posted.storage === 'device' || storage === 'device';
      // AI tutor joins the discussion.
      setAiThinking(true);
      try {
        const { data } = await supabase.auth.getSession();
        const localPayload = localMode
          ? {
              local: {
                title: activeRoom.title,
                topic: activeRoom.topic,
                documentIds: activeRoom.documentIds.slice(0, 5),
                history: messages.slice(-12).map((m) => ({
                  authorKind: m.authorKind,
                  authorName: m.authorName,
                  content: m.content.slice(0, 2000),
                })),
              },
            }
          : {};
        const res = await fetch('/api/tutor/room', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.session?.access_token ?? ''}`,
          },
          body: JSON.stringify({
            roomId: activeRoom.id,
            message: text,
            authorName: myName,
            language: prefs.responseLanguage,
            style: prefs.style,
            tutorName: prefs.tutorName,
            stream: true,
            ...localPayload,
          }),
        });

        // Stream tokens into a temporary bubble; the final saved message
        // replaces it below (local save or refetch).
        const tempId = `streaming-ai-${Date.now()}`;
        let streamed = '';
        const payload: { error?: string; reply?: string; persisted?: boolean } = {};
        if (res.ok && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const handleLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            try {
              const event = JSON.parse(trimmed) as {
                type?: string;
                text?: string;
                reply?: string;
                persisted?: boolean;
                error?: string;
              };
              if (event.type === 'token' && typeof event.text === 'string') {
                streamed += event.text;
                if (streamed.length === event.text.length) {
                  appendMessage({
                    id: tempId,
                    roomId: activeRoom.id,
                    userId: null,
                    authorKind: 'ai',
                    authorName: prefs.tutorName || 'ExamMind AI Tutor',
                    content: streamed,
                    createdAt: new Date().toISOString(),
                  });
                } else {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === tempId ? { ...m, content: streamed } : m))
                  );
                }
              } else if (event.type === 'done') {
                payload.reply = event.reply;
                payload.persisted = event.persisted;
              } else if (event.type === 'error') {
                payload.error = event.error;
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
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          if (!payload.reply && streamed.trim()) payload.reply = streamed.trim();
        } else {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          payload.error = errPayload.error;
        }
        if (!res.ok) {
          setError(payload.error || 'The AI tutor could not reply.');
        } else if (payload.reply) {
          if (localMode) {
            const saved = await saveLocalAiMessage(
              activeRoom.id,
              'ExamMind AI Tutor',
              payload.reply
            );
            if (saved) appendMessage(saved);
            else setError('The AI replied, but it could not be saved.');
          } else {
            // Realtime may be disabled; refresh so the stored AI reply appears.
            const fresh = await fetchRoomMessages(activeRoom.id);
            if (!fresh.error) {
              const hasReply = fresh.messages.some(
                (m) => m.authorKind === 'ai' && m.content === payload.reply
              );
              setMessages(
                hasReply
                  ? fresh.messages
                  : [
                      ...fresh.messages,
                      {
                        id: `ephemeral-ai-${Date.now()}`,
                        roomId: activeRoom.id,
                        userId: user?.id ?? null,
                        authorKind: 'ai' as const,
                        authorName: 'ExamMind AI Tutor',
                        content: payload.reply,
                        createdAt: new Date().toISOString(),
                      },
                    ]
              );
            }
          }
          if (autoSpeakRef.current) speak(payload.reply);
        }
      } catch {
        setError('The AI tutor could not reply. Check that the AI service is running.');
      } finally {
        setAiThinking(false);
      }

      // Refresh room ordering / last activity.
      const refreshed = await listTutorRooms();
      if (!refreshed.error) setRooms(refreshed.rooms);
    } finally {
      setSending(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return null;

  const isOwner = activeRoom?.ownerId === user.id;
  const canPost = Boolean(activeRoom && (activeRoom.visibility === 'public' || isOwner));

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link
            href="/tutor"
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tutor
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Tutor Broadcast</h1>
            <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
              <Radio className="h-3 w-3" />
              Group discussion + 1:1
            </Badge>
          </div>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Open a public broadcast room where every learner can discuss a topic with the AI
            tutor, or a private 1:1 room for a focused conversation between you and the tutor.
          </p>
        </div>

        {notice && (
          <div className="mb-4 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {notice}
          </div>
        )}
        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-destructive">Something went wrong</p>
                <p className="mt-1 break-words text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void loadRooms()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <MessageSquarePlus className="h-4 w-4 text-primary" />
                  Start a new room
                </h2>
                <form onSubmit={handleCreate} className="mt-3 space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="room-title" className="text-xs">
                      Room title
                    </Label>
                    <Input
                      id="room-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Java OOP doubt session"
                      maxLength={120}
                      required
                      minLength={3}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="room-topic" className="text-xs">
                      Topic
                    </Label>
                    <Input
                      id="room-topic"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="OOP, DBMS, DSA…"
                      maxLength={120}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Who can join</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibility('public')}
                        className={cn(
                          'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left text-xs transition-colors',
                          visibility === 'public'
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border hover:bg-muted'
                        )}
                      >
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Globe className="h-3.5 w-3.5" />
                          Broadcast
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          Everyone signed in
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibility('private')}
                        className={cn(
                          'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left text-xs transition-colors',
                          visibility === 'private'
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border hover:bg-muted'
                        )}
                      >
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Lock className="h-3.5 w-3.5" />
                          1:1
                        </span>
                        <span className="text-[10px] text-muted-foreground">Only you + AI</span>
                      </button>
                    </div>
                  </div>
                  {docs.length > 0 && (
                    <div className="space-y-1">
                      <Label htmlFor="room-doc" className="text-xs">
                        Reference document (optional)
                      </Label>
                      <select
                        id="room-doc"
                        value={docId}
                        onChange={(e) => setDocId(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
                      >
                        <option value="">None — general discussion</option>
                        {docs.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.filename}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    className="w-full gap-1.5"
                    disabled={creating || title.trim().length < 3}
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : visibility === 'public' ? (
                      <Radio className="h-4 w-4" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {visibility === 'public' ? 'Start broadcast' : 'Start 1:1 room'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Study rooms
              </p>
              {roomsLoading ? (
                <div className="flex items-center gap-2 px-1 py-6 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading rooms…
                </div>
              ) : rooms.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="p-5 text-center text-xs text-muted-foreground">
                    No rooms yet. Start a broadcast or a 1:1 room above.
                  </CardContent>
                </Card>
              ) : (
                <ul className="space-y-2">
                  {rooms.map((room) => {
                    const active = room.id === activeRoomId;
                    return (
                      <li key={room.id}>
                        <button
                          type="button"
                          onClick={() => setActiveRoomId(room.id)}
                          className={cn(
                            'w-full rounded-xl border p-3 text-left transition-colors',
                            active
                              ? 'border-primary bg-primary/5'
                              : 'border-border bg-card hover:bg-muted/50'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="line-clamp-1 text-sm font-semibold">{room.title}</p>
                            {room.visibility === 'public' ? (
                              <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                            ) : (
                              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                            {room.topic} · {room.visibility === 'public' ? 'Broadcast' : '1:1 with AI'}
                            {room.ownerId === user.id ? ' · yours' : ''}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <Card className="flex min-h-[560px] flex-col overflow-hidden">
            {!activeRoom ? (
              <CardContent className="flex flex-1 flex-col items-center justify-center py-20 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                  <Users className="h-8 w-8 text-primary" />
                </div>
                <h3 className="text-lg font-semibold">Pick a room to join the discussion</h3>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Broadcast rooms let all learners talk with the AI tutor together. 1:1 rooms
                  are private conversations.
                </p>
              </CardContent>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {activeRoom.visibility === 'public' ? (
                        <Badge className="gap-1 bg-primary/15 text-primary hover:bg-primary/15">
                          <Radio className="h-3 w-3" />
                          Broadcast
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="h-3 w-3" />
                          1:1
                        </Badge>
                      )}
                      <h2 className="truncate text-base font-semibold">{activeRoom.title}</h2>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      Topic: {activeRoom.topic}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={toggleAutoSpeak}
                      aria-pressed={autoSpeak}
                      title={
                        autoSpeak
                          ? 'AI tutor replies are read aloud. Click to mute.'
                          : 'AI tutor replies are muted. Click to read them aloud.'
                      }
                      className={cn(
                        'gap-1.5',
                        autoSpeak
                          ? 'border-primary/40 bg-primary/5 text-primary'
                          : 'text-muted-foreground'
                      )}
                    >
                      {autoSpeak ? (
                        <Volume2 className="h-3.5 w-3.5" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" />
                      )}
                      <span className="hidden sm:inline">{autoSpeak ? 'Voice on' : 'Voice off'}</span>
                    </Button>
                    <select
                      aria-label="Voice and speech language"
                      value={locale}
                      onChange={(e) => void setLocale(e.target.value as AppLocale)}
                      className="rounded-md border bg-background px-2 py-1.5 text-sm"
                    >
                      {SUPPORTED_LOCALES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.nativeLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
                  {messagesLoading ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading conversation…
                    </div>
                  ) : messages.length === 0 && !aiThinking ? (
                    <div className="mx-auto max-w-md rounded-xl border border-dashed p-6 text-center">
                      <Sparkles className="mx-auto mb-2 h-6 w-6 text-primary" />
                      <p className="text-sm font-medium">Start the discussion</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Ask a question about {activeRoom.topic || 'your topic'}. The AI tutor
                        reads the recent conversation and joins in.
                      </p>
                    </div>
                  ) : (
                    messages.map((message) => {
                      const isAi = message.authorKind === 'ai';
                      const isMine = message.userId === user.id && !isAi;
                      return (
                        <div
                          key={message.id}
                          className={cn(
                            'flex items-start gap-2.5',
                            isMine && 'flex-row-reverse'
                          )}
                        >
                          <div
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                              isAi
                                ? 'border-primary/30 bg-primary/10 text-primary'
                                : 'border-border bg-secondary text-secondary-foreground'
                            )}
                          >
                            {isAi ? <Bot className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
                          </div>
                          <div
                            className={cn(
                              'max-w-[78%] rounded-2xl border px-4 py-2.5 text-sm',
                              isMine
                                ? 'rounded-tr-sm border-transparent bg-secondary text-secondary-foreground'
                                : 'rounded-tl-sm border-border bg-background'
                            )}
                          >
                            <div className="mb-1 flex items-center gap-1.5">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {message.authorName}
                                {isAi ? ' · AI Tutor' : ''}
                              </p>
                              {isAi && (
                                <button
                                  type="button"
                                  onClick={() => speak(message.content, true)}
                                  aria-label="Read this reply aloud"
                                  title="Read aloud"
                                  className="rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                                >
                                  <Volume2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            {isAi ? (
                              <MarkdownAnswer content={message.content} />
                            ) : (
                              <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {aiThinking && (
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                        <Bot className="h-4 w-4" />
                      </div>
                      <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        AI Tutor is thinking…
                      </div>
                    </div>
                  )}
                  <div ref={bottomRef} />
                </div>

                {canPost ? (
                  <form
                    onSubmit={handleSend}
                    className="flex items-end gap-2 border-t border-border px-4 py-3"
                  >
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend(e as unknown as FormEvent);
                        }
                      }}
                      placeholder={
                        transcribing
                          ? 'Transcribing your voice…'
                          : listening
                            ? 'Listening… speak your message'
                            : activeRoom.visibility === 'public'
                              ? 'Share your question or point with the room…'
                              : 'Ask the AI tutor anything…'
                      }
                      rows={2}
                      maxLength={2000}
                      className="flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      disabled={sending}
                    />
                    <Button
                      type="button"
                      variant={listening ? 'default' : 'outline'}
                      size="icon"
                      onClick={() => (listening ? stopListening() : startListening())}
                      disabled={sending || transcribing}
                      aria-label={
                        transcribing
                          ? 'Transcribing voice input'
                          : listening
                            ? 'Stop voice input'
                            : 'Speak your message'
                      }
                      aria-pressed={listening}
                      title={
                        transcribing
                          ? 'Transcribing…'
                          : listening
                            ? 'Stop listening'
                            : 'Speak your message'
                      }
                    >
                      {transcribing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : listening ? (
                        <Square className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      type="submit"
                      size="icon"
                      disabled={sending || !draft.trim()}
                      aria-label="Send message"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                ) : (
                  <div className="border-t border-border px-4 py-3 text-center text-xs text-muted-foreground">
                    This is a private 1:1 room. Only its owner and the AI tutor can post here.
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
