import { supabase } from './supabase';

/**
 * Teacher classes: a teacher creates a class with a join code, students join
 * with that code. Cloud-first (`classes` / `class_members` with RLS);
 * while those tables are not applied, classes/memberships are kept per
 * signed-in user in localStorage so the page still works on this device.
 */

export interface StudyClass {
  id: string;
  name: string;
  code: string;
  ownerId: string;
  createdAt: string;
  memberCount: number;
}

export interface ClassMembership {
  classId: string;
  className: string;
  code: string;
  role: 'teacher' | 'student';
}

export interface ClassesData {
  teaching: StudyClass[];
  learning: ClassMembership[];
}

interface LocalClassesData {
  owned: StudyClass[];
  memberships: ClassMembership[];
}

const LOCAL_PREFIX = 'exammind.classes.v1:';

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateClassCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

async function getUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function isMissing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /classes|class_members|schema cache|does not exist/i.test(error.message ?? '')
  );
}

function readLocal(userId: string): LocalClassesData {
  const empty: LocalClassesData = { owned: [], memberships: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${userId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalClassesData>;
    return {
      owned: Array.isArray(parsed.owned) ? parsed.owned : [],
      memberships: Array.isArray(parsed.memberships) ? parsed.memberships : [],
    };
  } catch {
    return empty;
  }
}

function writeLocal(userId: string, data: LocalClassesData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_PREFIX}${userId}`, JSON.stringify(data));
  } catch {
    // Storage blocked/full; the caller still sees its result.
  }
}

function localData(userId: string): ClassesData {
  const local = readLocal(userId);
  return {
    teaching: local.owned,
    learning: local.memberships.filter((m) => m.role === 'student'),
  };
}

/** Upload locally created classes once the cloud tables exist (best effort). */
async function syncLocalClasses(userId: string): Promise<void> {
  const local = readLocal(userId);
  if (local.owned.length === 0) return;
  const rows = local.owned.map((c) => ({
    id: c.id,
    owner_id: userId,
    name: c.name,
    code: c.code,
    created_at: c.createdAt,
  }));
  const { error } = await supabase.from('classes').upsert(rows, { onConflict: 'id' });
  if (error) return;
  const memberRows = local.owned.map((c) => ({
    class_id: c.id,
    user_id: userId,
    role: 'teacher' as const,
  }));
  const { error: memberError } = await supabase
    .from('class_members')
    .upsert(memberRows, { onConflict: 'class_id,user_id' });
  if (!memberError) writeLocal(userId, { owned: [], memberships: local.memberships });
}

export async function loadClasses(): Promise<ClassesData> {
  const userId = await getUserId();
  if (!userId) throw new Error('Sign in required to view your classes.');

  const [ownedRes, memberRes] = await Promise.all([
    supabase
      .from('classes')
      .select('id, name, code, owner_id, created_at')
      .eq('owner_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('class_members')
      .select('role, classes!inner(id, name, code, owner_id)')
      .eq('user_id', userId),
  ]);

  if (isMissing(ownedRes.error) || isMissing(memberRes.error)) {
    return localData(userId);
  }
  if (ownedRes.error) throw new Error(ownedRes.error.message);
  if (memberRes.error) throw new Error(memberRes.error.message);

  await syncLocalClasses(userId);

  const ownedIds = (ownedRes.data ?? []).map((c) => c.id as string);
  const counts = new Map<string, number>();
  if (ownedIds.length > 0) {
    const { data: memberRows } = await supabase
      .from('class_members')
      .select('class_id')
      .in('class_id', ownedIds);
    for (const row of memberRows ?? []) {
      counts.set(row.class_id as string, (counts.get(row.class_id as string) ?? 0) + 1);
    }
  }

  const teaching: StudyClass[] = (ownedRes.data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    code: c.code as string,
    ownerId: c.owner_id as string,
    createdAt: c.created_at as string,
    memberCount: counts.get(c.id as string) ?? 0,
  }));

  type MemberJoinRow = {
    role: string;
    classes: { id: string; name: string; code: string; owner_id: string } | null;
  };
  const learning: ClassMembership[] = ((memberRes.data ?? []) as unknown as MemberJoinRow[])
    .filter((m) => m.role === 'student' && m.classes)
    .map((m) => ({
      classId: m.classes!.id,
      className: m.classes!.name,
      code: m.classes!.code,
      role: 'student',
    }));

  return { teaching, learning };
}

export async function createClass(name: string): Promise<StudyClass> {
  const userId = await getUserId();
  if (!userId) throw new Error('Sign in required to create a class.');
  const trimmed = name.trim().slice(0, 120);
  if (!trimmed) throw new Error('Give your class a name.');

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = generateClassCode();
    const { data, error } = await supabase
      .from('classes')
      .insert({ owner_id: userId, name: trimmed, code })
      .select('id, name, code, owner_id, created_at')
      .single();
    if (!error && data) {
      await supabase.from('class_members').insert({
        class_id: data.id,
        user_id: userId,
        role: 'teacher',
      });
      return {
        id: data.id as string,
        name: data.name as string,
        code: data.code as string,
        ownerId: data.owner_id as string,
        createdAt: data.created_at as string,
        memberCount: 1,
      };
    }
    if (isMissing(error)) {
      const created: StudyClass = {
        id: newId(),
        name: trimmed,
        code,
        ownerId: userId,
        createdAt: new Date().toISOString(),
        memberCount: 1,
      };
      const local = readLocal(userId);
      writeLocal(userId, { ...local, owned: [created, ...local.owned] });
      return created;
    }
    if (error && error.code !== '23505') throw new Error(error.message);
    // 23505 = code collision: generate a new code and retry.
  }
  throw new Error('Could not create the class. Please try again.');
}

export async function joinClassByCode(rawCode: string): Promise<ClassMembership> {
  const userId = await getUserId();
  if (!userId) throw new Error('Sign in required to join a class.');
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (code.length < 6) throw new Error('Enter the full class code.');

  const { data: found, error } = await supabase
    .from('classes')
    .select('id, name, code, owner_id')
    .eq('code', code)
    .maybeSingle();

  if (isMissing(error)) {
    const local = readLocal(userId);
    const owned = local.owned.find((c) => c.code === code);
    if (!owned) throw new Error('No class with that code on this device. Check the code and try again.');
    const membership: ClassMembership = {
      classId: owned.id,
      className: owned.name,
      code: owned.code,
      role: 'student',
    };
    if (!local.memberships.some((m) => m.classId === owned.id)) {
      writeLocal(userId, { ...local, memberships: [...local.memberships, membership] });
    }
    return membership;
  }
  if (error) throw new Error(error.message);
  if (!found) throw new Error('No class with that code. Check it and try again.');

  const classId = found.id as string;
  const { error: insertError } = await supabase
    .from('class_members')
    .insert({ class_id: classId, user_id: userId, role: 'student' });
  if (insertError && insertError.code !== '23505') throw new Error(insertError.message);
  return {
    classId,
    className: found.name as string,
    code: found.code as string,
    role: 'student',
  };
}

export async function listClassMembers(classId: string): Promise<number> {
  const { data, error } = await supabase
    .from('class_members')
    .select('user_id')
    .eq('class_id', classId);
  if (error) return 0;
  return (data ?? []).length;
}
