import { supabase } from './supabase';

/**
 * Tutor broadcast rooms.
 *
 * - `public` rooms are shared study broadcasts: any signed-in learner can read
 *   and post, and the AI tutor replies in the room.
 * - `private` rooms are one-to-one spaces between their owner and the AI.
 *
 * Row-level security in `20261215180000_tutor_broadcast.sql` enforces both.
 *
 * Until that migration is applied, rooms and messages degrade honestly to
 * device-local storage (localStorage keyed by user id) so broadcast / 1:1
 * discussions still work on this browser. Once the tables exist, device rooms
 * and messages are uploaded automatically and the local copies are cleared.
 */

export const TUTOR_ROOMS_MIGRATION = 'supabase/migrations/20261215180000_tutor_broadcast.sql';

export type RoomVisibility = 'public' | 'private';
export type RoomMessageKind = 'user' | 'ai' | 'system';
export type RoomStorageMode = 'cloud' | 'device';

export interface TutorRoom {
  id: string;
  ownerId: string;
  title: string;
  topic: string;
  visibility: RoomVisibility;
  documentIds: string[];
  createdAt: string;
  lastMessageAt: string;
}

export interface TutorRoomMessage {
  id: string;
  roomId: string;
  userId: string | null;
  authorKind: RoomMessageKind;
  authorName: string;
  content: string;
  createdAt: string;
}

interface RoomRow {
  id: string;
  owner_id: string;
  title: string;
  topic: string;
  visibility: string;
  document_ids: string[] | null;
  created_at: string;
  last_message_at: string;
}

interface MessageRow {
  id: string;
  room_id: string;
  user_id: string | null;
  author_kind: string;
  author_name: string;
  content: string;
  created_at: string;
}

const LOCAL_ROOMS_PREFIX = 'exammind.tutor-rooms.v1:';
const LOCAL_MESSAGES_PREFIX = 'exammind.tutor-messages.v1:';
const ROOM_COLUMNS =
  'id, owner_id, title, topic, visibility, document_ids, created_at, last_message_at';
const MESSAGE_COLUMNS = 'id, room_id, user_id, author_kind, author_name, content, created_at';

function mapRoom(row: RoomRow): TutorRoom {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    topic: row.topic,
    visibility: row.visibility === 'private' ? 'private' : 'public',
    documentIds: Array.isArray(row.document_ids) ? row.document_ids : [],
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
  };
}

function mapMessage(row: MessageRow): TutorRoomMessage {
  const kind: RoomMessageKind =
    row.author_kind === 'ai' || row.author_kind === 'system' ? row.author_kind : 'user';
  return {
    id: row.id,
    roomId: row.room_id,
    userId: row.user_id,
    authorKind: kind,
    authorName: row.author_name,
    content: row.content,
    createdAt: row.created_at,
  };
}

function isMissingRelation(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST204' ||
    /schema cache|does not exist/i.test(error.message ?? '')
  );
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function roomsKey(userId: string): string {
  return `${LOCAL_ROOMS_PREFIX}${userId}`;
}

function messagesKey(userId: string): string {
  return `${LOCAL_MESSAGES_PREFIX}${userId}`;
}

function readLocalRooms(userId: string): TutorRoom[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(roomsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item): TutorRoom => ({
        id: typeof item.id === 'string' ? item.id : newId(),
        ownerId: typeof item.ownerId === 'string' ? item.ownerId : userId,
        title: typeof item.title === 'string' ? item.title : 'Study room',
        topic: typeof item.topic === 'string' && item.topic ? item.topic : 'General',
        visibility: item.visibility === 'private' ? 'private' : 'public',
        documentIds: Array.isArray(item.documentIds)
          ? item.documentIds.filter((id): id is string => typeof id === 'string')
          : [],
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        lastMessageAt:
          typeof item.lastMessageAt === 'string'
            ? item.lastMessageAt
            : typeof item.createdAt === 'string'
              ? item.createdAt
              : new Date().toISOString(),
      }))
      .filter((item) => item.title.length > 0);
  } catch {
    return [];
  }
}

function writeLocalRooms(userId: string, rooms: TutorRoom[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(roomsKey(userId), JSON.stringify(rooms));
  } catch {
    // Storage full or blocked: the caller still receives the in-memory room.
  }
}

function readLocalMessages(userId: string): TutorRoomMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(messagesKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item): TutorRoomMessage => {
        const authorKind: RoomMessageKind =
          item.authorKind === 'ai' || item.authorKind === 'system' ? item.authorKind : 'user';
        return {
          id: typeof item.id === 'string' ? item.id : newId(),
          roomId: typeof item.roomId === 'string' ? item.roomId : '',
          userId: typeof item.userId === 'string' ? item.userId : null,
          authorKind,
          authorName: typeof item.authorName === 'string' ? item.authorName : 'Learner',
          content: typeof item.content === 'string' ? item.content : '',
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        };
      })
      .filter((item) => item.roomId.length > 0 && item.content.length > 0);
  } catch {
    return [];
  }
}

function writeLocalMessages(userId: string, messages: TutorRoomMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep the local log bounded; the newest 500 messages are enough for device mode.
    const trimmed = [...messages]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .slice(-500);
    window.localStorage.setItem(messagesKey(userId), JSON.stringify(trimmed));
  } catch {
    // Storage full or blocked.
  }
}

function sortRooms(rooms: TutorRoom[]): TutorRoom[] {
  return [...rooms].sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );
}

function sortMessages(messages: TutorRoomMessage[]): TutorRoomMessage[] {
  return [...messages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

/** Upload device-only rooms/messages once the cloud tables exist. */
async function syncLocalToCloud(userId: string): Promise<boolean> {
  const rooms = readLocalRooms(userId);
  const messages = readLocalMessages(userId);
  if (rooms.length === 0 && messages.length === 0) return false;

  if (rooms.length > 0) {
    const { error } = await supabase.from('tutor_rooms').upsert(
      rooms.map((room) => ({
        id: room.id,
        owner_id: room.ownerId || userId,
        title: room.title.slice(0, 120),
        topic: (room.topic || 'General').slice(0, 120),
        visibility: room.visibility,
        document_ids: room.documentIds.slice(0, 10),
        created_at: room.createdAt,
        last_message_at: room.lastMessageAt,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) {
      // Another device may already have inserted these rows; keep local data if
      // the error is anything other than a duplicate/RLS-safe conflict.
      if (error.code !== '23505') return false;
    }
  }

  const roomIds = new Set(rooms.map((room) => room.id));
  const uploadable = messages.filter((message) => roomIds.has(message.roomId));
  if (uploadable.length > 0) {
    const { error } = await supabase.from('tutor_room_messages').upsert(
      uploadable.map((message) => ({
        id: message.id,
        room_id: message.roomId,
        user_id: message.userId ?? userId,
        author_kind: message.authorKind,
        author_name: message.authorName.slice(0, 60) || 'Learner',
        content: message.content.slice(0, 8000),
        created_at: message.createdAt,
      })),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error && error.code !== '23505') return false;
  }

  writeLocalRooms(userId, []);
  writeLocalMessages(userId, []);
  return true;
}

async function getUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

export async function listTutorRooms(): Promise<{
  rooms: TutorRoom[];
  migrationMissing: boolean;
  storage: RoomStorageMode;
  error: string | null;
}> {
  const userId = await getUserId();
  if (!userId) {
    return {
      rooms: [],
      migrationMissing: false,
      storage: 'device',
      error: 'Sign in to view study rooms.',
    };
  }

  const query = () =>
    supabase
      .from('tutor_rooms')
      .select(ROOM_COLUMNS)
      .order('last_message_at', { ascending: false })
      .limit(40);

  let { data, error } = await query();

  if (error && isMissingRelation(error)) {
    return {
      rooms: sortRooms(readLocalRooms(userId)),
      migrationMissing: true,
      storage: 'device',
      error: null,
    };
  }

  if (error) {
    return { rooms: [], migrationMissing: false, storage: 'cloud', error: error.message };
  }

  if (await syncLocalToCloud(userId)) {
    const refreshed = await query();
    if (refreshed.error) {
      return {
        rooms: [],
        migrationMissing: false,
        storage: 'cloud',
        error: refreshed.error.message,
      };
    }
    data = refreshed.data;
  }

  return {
    rooms: ((data ?? []) as RoomRow[]).map(mapRoom),
    migrationMissing: false,
    storage: 'cloud',
    error: null,
  };
}

export async function createTutorRoom(input: {
  title: string;
  topic: string;
  visibility: RoomVisibility;
  documentIds: string[];
}): Promise<{ room: TutorRoom | null; error: string | null; storage?: RoomStorageMode }> {
  const userId = await getUserId();
  if (!userId) {
    return { room: null, error: 'Sign in to start a study room.' };
  }

  const title = input.title.trim();
  if (title.length < 3) {
    return { room: null, error: 'Give the room a title of at least 3 characters.' };
  }

  const fields = {
    owner_id: userId,
    title: title.slice(0, 120),
    topic: (input.topic.trim() || 'General').slice(0, 120),
    visibility: input.visibility,
    document_ids: input.documentIds.slice(0, 10),
  };

  const { data, error } = await supabase
    .from('tutor_rooms')
    .insert(fields)
    .select(ROOM_COLUMNS)
    .single();

  if (!error) {
    return { room: mapRoom(data as RoomRow), error: null, storage: 'cloud' };
  }

  if (isMissingRelation(error)) {
    const now = new Date().toISOString();
    const room: TutorRoom = {
      id: newId(),
      ownerId: userId,
      title: fields.title,
      topic: fields.topic,
      visibility: fields.visibility,
      documentIds: fields.document_ids,
      createdAt: now,
      lastMessageAt: now,
    };
    writeLocalRooms(userId, [...readLocalRooms(userId), room]);
    return { room, error: null, storage: 'device' };
  }

  return { room: null, error: error.message };
}

export async function fetchRoomMessages(roomId: string): Promise<{
  messages: TutorRoomMessage[];
  error: string | null;
  storage: RoomStorageMode;
}> {
  const userId = await getUserId();
  const { data, error } = await supabase
    .from('tutor_room_messages')
    .select(MESSAGE_COLUMNS)
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error && isMissingRelation(error)) {
    if (!userId) return { messages: [], error: null, storage: 'device' };
    const local = readLocalMessages(userId)
      .filter((message) => message.roomId === roomId)
      .slice(-200);
    return { messages: sortMessages(local), error: null, storage: 'device' };
  }

  if (error) return { messages: [], error: error.message, storage: 'cloud' };
  return {
    messages: ((data ?? []) as MessageRow[]).map(mapMessage),
    error: null,
    storage: 'cloud',
  };
}

function touchLocalRoom(userId: string, roomId: string, at: string): void {
  const rooms = readLocalRooms(userId);
  writeLocalRooms(
    userId,
    rooms.map((room) =>
      room.id === roomId && at > room.lastMessageAt ? { ...room, lastMessageAt: at } : room
    )
  );
}

export async function postRoomMessage(input: {
  roomId: string;
  authorKind: RoomMessageKind;
  authorName: string;
  content: string;
}): Promise<{
  message: TutorRoomMessage | null;
  error: string | null;
  storage?: RoomStorageMode;
}> {
  const userId = await getUserId();
  if (!userId) {
    return { message: null, error: 'Sign in to post in this room.' };
  }

  const content = input.content.trim();
  if (!content) return { message: null, error: 'Write a message first.' };

  const { data, error } = await supabase
    .from('tutor_room_messages')
    .insert({
      room_id: input.roomId,
      user_id: userId,
      author_kind: input.authorKind,
      author_name: input.authorName.slice(0, 60) || 'Learner',
      content: content.slice(0, 8000),
    })
    .select(MESSAGE_COLUMNS)
    .single();

  if (!error) {
    return { message: mapMessage(data as MessageRow), error: null, storage: 'cloud' };
  }

  if (isMissingRelation(error)) {
    const createdAt = new Date().toISOString();
    const message: TutorRoomMessage = {
      id: newId(),
      roomId: input.roomId,
      userId,
      authorKind: input.authorKind,
      authorName: input.authorName.slice(0, 60) || 'Learner',
      content: content.slice(0, 8000),
      createdAt,
    };
    writeLocalMessages(userId, [...readLocalMessages(userId), message]);
    touchLocalRoom(userId, input.roomId, createdAt);
    return { message, error: null, storage: 'device' };
  }

  return { message: null, error: error.message };
}

/** Persist an AI tutor reply while in device-only mode. */
export async function saveLocalAiMessage(
  roomId: string,
  authorName: string,
  content: string
): Promise<TutorRoomMessage | null> {
  const userId = await getUserId();
  if (!userId) return null;
  const text = content.trim().slice(0, 8000);
  if (!text) return null;
  const createdAt = new Date().toISOString();
  const message: TutorRoomMessage = {
    id: newId(),
    roomId,
    userId,
    authorKind: 'ai',
    authorName: authorName.slice(0, 60) || 'ExamMind AI Tutor',
    content: text,
    createdAt,
  };
  writeLocalMessages(userId, [...readLocalMessages(userId), message]);
  touchLocalRoom(userId, roomId, createdAt);
  return message;
}

/** Live inserts for a room. Returns an unsubscribe function. */
export function subscribeToRoomMessages(
  roomId: string,
  onMessage: (message: TutorRoomMessage) => void
): () => void {
  const channel = supabase
    .channel(`tutor-room-${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'tutor_room_messages',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        const row = payload.new as MessageRow;
        if (row && row.id) onMessage(mapMessage(row));
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
