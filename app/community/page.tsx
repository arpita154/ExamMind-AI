'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Crown,
  ExternalLink,
  Globe2,
  Hash,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Trophy,
  UserMinus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  claimDailyLogin,
  communityErrorText,
  createCommunityChallenge,
  createCommunityResource,
  createStudyCommunity,
  deleteCommunityResource,
  deleteStudyCommunity,
  getCommunityLeaderboard,
  getMyCommunityProfile,
  getMyCommunityStats,
  joinCommunityChallenge,
  joinStudyCommunity,
  leaveStudyCommunity,
  listChallengeEntries,
  listCommunityChallenges,
  listCommunityChannels,
  listCommunityMessages,
  listCommunityResources,
  listStudyCommunities,
  regenerateCommunityInvite,
  reviewCommunityChallengeEntry,
  reviewCommunityResource,
  sendCommunityMessage,
  subscribeToCommunityMessages,
  submitCommunityChallenge,
  updateCommunityProfile,
  updateCommunityResource,
  type CommunityChallenge,
  type CommunityChallengeDifficulty,
  type CommunityChallengeEntryRow,
  type CommunityChannel,
  type CommunityMessage,
  type CommunityProfile,
  type CommunityResource,
  type CommunityResourceStatus,
  type CommunityStats,
  type LeaderboardEntry,
  type StudyCommunity,
} from '@/lib/community-store';

const LEVELS = [
  { name: 'Newcomer', min: 0 },
  { name: 'Starter', min: 1 },
  { name: 'Builder', min: 50 },
  { name: 'Achiever', min: 150 },
  { name: 'Scholar', min: 300 },
  { name: 'Leader', min: 600 },
];

const POINT_RULES = [
  { action: 'Daily check-in', points: 5, note: 'Once per day' },
  { action: 'MCQ attempt', points: 2, note: 'Up to 20 points a day' },
  { action: 'Flashcard review', points: 1, note: 'Up to 15 points a day' },
  { action: 'Mock test completed', points: 20, note: 'Up to 3 a day' },
  { action: 'DSA problem solved', points: 15, note: 'Once per problem' },
  { action: 'Community message', points: 1, note: 'Up to 5 a day' },
  { action: 'Resource approved', points: 10, note: 'After admin review' },
  { action: 'Challenge approved', points: 20, note: 'Set by the challenge' },
];

const STATUS_STYLES: Record<CommunityResourceStatus, string> = {
  pending: 'border-transparent bg-warning/10 text-warning',
  approved: 'border-transparent bg-success/10 text-success',
  rejected: 'border-transparent bg-destructive/10 text-destructive',
};

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function relativeDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatDistanceToNow(date, { addSuffix: true });
}

function shortDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return format(date, 'd MMM yyyy');
}

function levelProgress(points: number): {
  level: string;
  next: string | null;
  percent: number;
  remaining: number;
} {
  let current = LEVELS[0];
  let next: (typeof LEVELS)[number] | null = null;
  for (let index = 0; index < LEVELS.length; index += 1) {
    if (points >= LEVELS[index].min) {
      current = LEVELS[index];
      next = LEVELS[index + 1] ?? null;
    }
  }
  if (!next) {
    return { level: current.name, next: null, percent: 100, remaining: 0 };
  }
  const span = next.min - current.min;
  const percent = span > 0 ? Math.min(100, Math.round(((points - current.min) / span) * 100)) : 0;
  return {
    level: current.name,
    next: next.name,
    percent,
    remaining: Math.max(0, next.min - points),
  };
}

function initials(handle: string): string {
  return handle.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || 'EM';
}

function challengeState(challenge: CommunityChallenge): {
  open: boolean;
  label: string;
} {
  const now = Date.now();
  const starts = new Date(challenge.startsAt).getTime();
  const ends = challenge.endsAt ? new Date(challenge.endsAt).getTime() : null;
  if (!challenge.isActive) return { open: false, label: 'Archived' };
  if (starts > now) return { open: false, label: 'Upcoming' };
  if (ends !== null && ends <= now) return { open: false, label: 'Closed' };
  return { open: true, label: 'Open now' };
}

export default function CommunityPage() {
  const { user, role, fullName } = useAuth();
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [stats, setStats] = useState<CommunityStats | null>(null);
  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [challenges, setChallenges] = useState<CommunityChallenge[]>([]);
  const [resources, setResources] = useState<CommunityResource[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);

  const [tab, setTab] = useState('overview');

  const [profileForm, setProfileForm] = useState({
    handle: '',
    bio: '',
    leaderboardOptIn: false,
    showActivity: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [communities, setCommunities] = useState<StudyCommunity[]>([]);
  const [activeCommunityId, setActiveCommunityId] = useState<string | null>(null);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [communityDialog, setCommunityDialog] = useState<'create' | 'join' | null>(null);
  const [communityForm, setCommunityForm] = useState({ name: '', description: '' });
  const [joinCode, setJoinCode] = useState('');
  const [communityBusy, setCommunityBusy] = useState(false);
  const [communityFormError, setCommunityFormError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [resourceStatus, setResourceStatus] = useState<CommunityResourceStatus | 'all'>(
    'approved'
  );
  const [resourceSubject, setResourceSubject] = useState('');
  const [resourceQuery, setResourceQuery] = useState('');
  const [resourceDialogOpen, setResourceDialogOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<CommunityResource | null>(null);
  const [resourceForm, setResourceForm] = useState({
    title: '',
    url: '',
    description: '',
    subject: 'General',
  });
  const [resourceSaving, setResourceSaving] = useState(false);
  const [resourceFormError, setResourceFormError] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<CommunityResource | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const [challengeDialogOpen, setChallengeDialogOpen] = useState(false);
  const [challengeForm, setChallengeForm] = useState({
    title: '',
    description: '',
    difficulty: 'medium' as CommunityChallengeDifficulty,
    points: 20,
    startsAt: '',
    endsAt: '',
  });
  const [challengeSaving, setChallengeSaving] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [submitTarget, setSubmitTarget] = useState<CommunityChallenge | null>(null);
  const [solutionForm, setSolutionForm] = useState({ url: '', notes: '' });
  const [submittingSolution, setSubmittingSolution] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [entriesTarget, setEntriesTarget] = useState<CommunityChallenge | null>(null);
  const [entries, setEntries] = useState<CommunityChallengeEntryRow[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [reviewingEntryKey, setReviewingEntryKey] = useState<string | null>(null);

  const loadCommunity = useCallback(async (options?: { claim?: boolean }) => {
    setLoading(true);
    setError(null);
    try {
      const [
        profileRow,
        statsRow,
        leaderboardRows,
        channelRows,
        resourceRows,
        challengeRows,
        communityRows,
      ] = await Promise.all([
        getMyCommunityProfile(),
        getMyCommunityStats(),
        getCommunityLeaderboard(10),
        listCommunityChannels(),
        listCommunityResources({ status: 'all' }),
        listCommunityChallenges(),
        listStudyCommunities(),
      ]);

      setProfile(profileRow);
      setProfileForm({
        handle: profileRow.handle,
        bio: profileRow.bio,
        leaderboardOptIn: profileRow.leaderboardOptIn,
        showActivity: profileRow.showActivity,
      });
      setStats(statsRow);
      setLeaderboard(leaderboardRows);
      setChannels(channelRows);
      setResources(resourceRows);
      setChallenges(challengeRows);
      setCommunities(communityRows);
      setActiveChannelId((current) =>
        current && channelRows.some((channel) => channel.id === current)
          ? current
          : channelRows[0]?.id ?? null
      );

      if (options?.claim) {
        try {
          const claimed = await claimDailyLogin();
          if (claimed.awarded > 0) {
            setNotice(`Daily check-in: +${claimed.awarded} effort points.`);
            const fresh = await getMyCommunityStats();
            setStats(fresh);
            const board = await getCommunityLeaderboard(10);
            setLeaderboard(board);
          }
        } catch {
          // A daily check-in failure should never block the community page.
        }
      }
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCommunity({ claim: true });
  }, [loadCommunity]);

  const refreshStats = useCallback(async () => {
    try {
      const [statsRow, leaderboardRows] = await Promise.all([
        getMyCommunityStats(),
        getCommunityLeaderboard(10),
      ]);
      setStats(statsRow);
      setLeaderboard(leaderboardRows);
    } catch {
      // Stats are read-only chrome; keep the current values on a transient error.
    }
  }, []);

  const activeCommunity = useMemo(
    () => communities.find((community) => community.id === activeCommunityId) ?? null,
    [activeCommunityId, communities]
  );

  const loadChannelsFor = useCallback(async (communityId: string | null) => {
    setChannelsLoading(true);
    setMessageError(null);
    try {
      const rows = await listCommunityChannels(communityId);
      setChannels(rows);
      setActiveChannelId(rows[0]?.id ?? null);
    } catch (err) {
      setChannels([]);
      setActiveChannelId(null);
      setMessageError(communityErrorText(err));
    } finally {
      setChannelsLoading(false);
    }
  }, []);

  const selectCommunity = useCallback(
    async (communityId: string | null) => {
      setActiveCommunityId(communityId);
      setCopiedInvite(false);
      await loadChannelsFor(communityId);
    },
    [loadChannelsFor]
  );

  const handleCreateCommunity = async (event: FormEvent) => {
    event.preventDefault();
    if (communityBusy) return;
    setCommunityBusy(true);
    setCommunityFormError(null);
    try {
      const created = await createStudyCommunity(communityForm);
      setCommunities(await listStudyCommunities());
      setCommunityDialog(null);
      setCommunityForm({ name: '', description: '' });
      setNotice(`"${created.name}" is ready. Invite code: ${created.inviteCode}`);
      await selectCommunity(created.id);
    } catch (err) {
      setCommunityFormError(communityErrorText(err));
    } finally {
      setCommunityBusy(false);
    }
  };

  const handleJoinCommunity = async (event: FormEvent) => {
    event.preventDefault();
    if (communityBusy) return;
    setCommunityBusy(true);
    setCommunityFormError(null);
    try {
      const joined = await joinStudyCommunity(joinCode);
      setCommunities(await listStudyCommunities());
      setCommunityDialog(null);
      setJoinCode('');
      setNotice(`You joined "${joined.name}".`);
      await selectCommunity(joined.id);
    } catch (err) {
      setCommunityFormError(communityErrorText(err));
    } finally {
      setCommunityBusy(false);
    }
  };

  const handleLeaveCommunity = async () => {
    if (!activeCommunity) return;
    if (!window.confirm(`Leave "${activeCommunity.name}"? You can rejoin with its invite code.`)) {
      return;
    }
    setCommunityBusy(true);
    try {
      await leaveStudyCommunity(activeCommunity.id);
      setCommunities(await listStudyCommunities());
      setNotice(`You left "${activeCommunity.name}".`);
      await selectCommunity(null);
    } catch (err) {
      setMessageError(communityErrorText(err));
    } finally {
      setCommunityBusy(false);
    }
  };

  const handleDeleteCommunity = async () => {
    if (!activeCommunity) return;
    if (
      !window.confirm(
        `Delete "${activeCommunity.name}"? Its channels and messages will be removed for everyone. This cannot be undone.`
      )
    ) {
      return;
    }
    setCommunityBusy(true);
    try {
      await deleteStudyCommunity(activeCommunity.id);
      setCommunities(await listStudyCommunities());
      setNotice(`"${activeCommunity.name}" was deleted.`);
      await selectCommunity(null);
    } catch (err) {
      setMessageError(communityErrorText(err));
    } finally {
      setCommunityBusy(false);
    }
  };

  const rotateInvite = async () => {
    if (!activeCommunity) return;
    setCommunityBusy(true);
    try {
      const code = await regenerateCommunityInvite(activeCommunity.id);
      setCommunities(await listStudyCommunities());
      setNotice(`New invite code: ${code}`);
      setCopiedInvite(false);
    } catch (err) {
      setMessageError(communityErrorText(err));
    } finally {
      setCommunityBusy(false);
    }
  };

  const copyInvite = async () => {
    if (!activeCommunity) return;
    try {
      await navigator.clipboard.writeText(activeCommunity.inviteCode);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setMessageError('Could not copy automatically — select the code and copy it manually.');
    }
  };

  const refreshResources = useCallback(async () => {
    if (error) return;
    setResourcesLoading(true);
    try {
      const rows = await listCommunityResources({
        status: resourceStatus,
        subject: resourceSubject || undefined,
        query: resourceQuery,
      });
      setResources(rows);
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setResourcesLoading(false);
    }
  }, [error, resourceQuery, resourceStatus, resourceSubject]);

  useEffect(() => {
    void refreshResources();
  }, [refreshResources]);

  const refreshChallenges = useCallback(async () => {
    try {
      setChallenges(await listCommunityChallenges());
    } catch (err) {
      setError(communityErrorText(err));
    }
  }, []);

  useEffect(() => {
    if (!activeChannelId) {
      setMessages([]);
      return;
    }
    let active = true;
    setMessagesLoading(true);
    setMessageError(null);

    const loadMessages = () =>
      listCommunityMessages(activeChannelId)
        .then((rows) => {
          if (active) setMessages(rows);
        })
        .catch((err) => {
          if (active) setMessageError(communityErrorText(err));
        });

    void loadMessages().finally(() => {
      if (active) setMessagesLoading(false);
    });

    const unsubscribe = subscribeToCommunityMessages(activeChannelId, () => {
      void loadMessages();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeChannelId]);

  useEffect(() => {
    const node = messagesEndRef.current;
    if (node) node.scrollIntoView({ block: 'end' });
  }, [messages]);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const resource of resources) {
      if (resource.subject) set.add(resource.subject);
    }
    if (set.size === 0) set.add('General');
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [resources]);

  const activeChannel = useMemo(
    () => channels.find((channel) => channel.id === activeChannelId) ?? null,
    [activeChannelId, channels]
  );

  const myLevel = useMemo(
    () => levelProgress(stats?.totalPoints ?? 0),
    [stats?.totalPoints]
  );

  const approvedCount = useMemo(
    () => resources.filter((resource) => resource.status === 'approved').length,
    [resources]
  );

  const recentResources = useMemo(
    () => resources.filter((resource) => resource.status === 'approved').slice(0, 3),
    [resources]
  );

  const saveProfile = async (patch?: Partial<typeof profileForm>) => {
    const next = { ...profileForm, ...patch };
    setSavingProfile(true);
    setProfileError(null);
    setNotice(null);
    try {
      const updated = await updateCommunityProfile(next);
      setProfile(updated);
      setProfileForm({
        handle: updated.handle,
        bio: updated.bio,
        leaderboardOptIn: updated.leaderboardOptIn,
        showActivity: updated.showActivity,
      });
      setNotice('Community profile updated.');
      await refreshStats();
    } catch (err) {
      setProfileError(communityErrorText(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleProfileSubmit = (event: FormEvent) => {
    event.preventDefault();
    void saveProfile();
  };

  const toggleLeaderboard = async (checked: boolean) => {
    setProfileForm((current) => ({ ...current, leaderboardOptIn: checked }));
    await saveProfile({ leaderboardOptIn: checked });
  };

  const handleSendMessage = async () => {
    const body = composer.trim();
    if (!body || !activeChannelId || sending) return;
    setSending(true);
    setMessageError(null);
    try {
      const message = await sendCommunityMessage(activeChannelId, body);
      setMessages((current) => [
        ...current.filter((row) => row.id !== message.id),
        message,
      ]);
      setComposer('');
      await refreshStats();
    } catch (err) {
      setMessageError(communityErrorText(err));
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  };

  const openCreateResource = () => {
    setEditingResource(null);
    setResourceForm({ title: '', url: '', description: '', subject: 'General' });
    setResourceFormError(null);
    setResourceDialogOpen(true);
  };

  const openEditResource = (resource: CommunityResource) => {
    setEditingResource(resource);
    setResourceForm({
      title: resource.title,
      url: resource.url,
      description: resource.description,
      subject: resource.subject,
    });
    setResourceFormError(null);
    setResourceDialogOpen(true);
  };

  const handleResourceSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (resourceSaving) return;
    setResourceSaving(true);
    setResourceFormError(null);
    try {
      if (editingResource) {
        await updateCommunityResource(editingResource.id, resourceForm);
        setNotice('Resource updated. Content edits return to pending review.');
      } else {
        await createCommunityResource(resourceForm);
        setNotice('Resource submitted for admin review.');
      }
      setResourceDialogOpen(false);
      setResourceStatus('all');
      await refreshResources();
    } catch (err) {
      setResourceFormError(communityErrorText(err));
    } finally {
      setResourceSaving(false);
    }
  };

  const handleDeleteResource = async (resource: CommunityResource) => {
    if (!window.confirm(`Remove “${resource.title}” from Community?`)) return;
    setNotice(null);
    try {
      await deleteCommunityResource(resource.id);
      setNotice('Resource removed.');
      await refreshResources();
    } catch (err) {
      setError(communityErrorText(err));
    }
  };

  const handleReviewResource = async (approve: boolean) => {
    if (!reviewTarget || reviewing) return;
    setReviewing(true);
    try {
      await reviewCommunityResource(reviewTarget.id, approve, reviewNote);
      setNotice(approve ? 'Resource approved.' : 'Resource rejected.');
      setReviewTarget(null);
      setReviewNote('');
      await refreshResources();
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setReviewing(false);
    }
  };

  const handleJoinChallenge = async (challenge: CommunityChallenge) => {
    setJoiningId(challenge.id);
    setNotice(null);
    try {
      await joinCommunityChallenge(challenge.id);
      setNotice(`Joined “${challenge.title}”.`);
      await refreshChallenges();
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setJoiningId(null);
    }
  };

  const openSubmitChallenge = (challenge: CommunityChallenge) => {
    setSubmitTarget(challenge);
    setSolutionForm({
      url: challenge.myEntry?.solutionUrl ?? '',
      notes: challenge.myEntry?.solutionNotes ?? '',
    });
  };

  const handleSubmitSolution = async (event: FormEvent) => {
    event.preventDefault();
    if (!submitTarget || submittingSolution) return;
    setSubmittingSolution(true);
    try {
      await submitCommunityChallenge(submitTarget.id, solutionForm.url, solutionForm.notes);
      setNotice('Solution submitted for review.');
      setSubmitTarget(null);
      await refreshChallenges();
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setSubmittingSolution(false);
    }
  };

  const handleCreateChallenge = async (event: FormEvent) => {
    event.preventDefault();
    if (challengeSaving) return;
    setChallengeSaving(true);
    setChallengeError(null);
    try {
      await createCommunityChallenge({
        title: challengeForm.title,
        description: challengeForm.description,
        difficulty: challengeForm.difficulty,
        points: challengeForm.points,
        startsAt: challengeForm.startsAt
          ? new Date(challengeForm.startsAt).toISOString()
          : new Date().toISOString(),
        endsAt: challengeForm.endsAt
          ? new Date(challengeForm.endsAt).toISOString()
          : null,
      });
      setChallengeDialogOpen(false);
      setChallengeForm({
        title: '',
        description: '',
        difficulty: 'medium',
        points: 20,
        startsAt: '',
        endsAt: '',
      });
      setNotice('Challenge created.');
      await refreshChallenges();
    } catch (err) {
      setChallengeError(communityErrorText(err));
    } finally {
      setChallengeSaving(false);
    }
  };

  const openEntries = async (challenge: CommunityChallenge) => {
    setEntriesTarget(challenge);
    setEntries([]);
    setEntriesLoading(true);
    try {
      setEntries(await listChallengeEntries(challenge.id));
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setEntriesLoading(false);
    }
  };

  const handleReviewEntry = async (
    entry: CommunityChallengeEntryRow,
    approve: boolean
  ) => {
    if (!entriesTarget) return;
    const key = `${entry.userId}-${approve ? 'approve' : 'reject'}`;
    setReviewingEntryKey(key);
    try {
      await reviewCommunityChallengeEntry(entriesTarget.id, entry.userId, approve, '');
      setNotice(
        approve
          ? `Approved ${entry.handle}'s submission.`
          : `Rejected ${entry.handle}'s submission.`
      );
      setEntries(await listChallengeEntries(entriesTarget.id));
      await refreshChallenges();
    } catch (err) {
      setError(communityErrorText(err));
    } finally {
      setReviewingEntryKey(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex flex-col items-center justify-center gap-3 py-28">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Opening your study community…</p>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">Community</h1>
              <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
                <Users className="h-3 w-3" />
                Handles only
              </Badge>
            </div>
            <p className="mt-2 max-w-3xl text-muted-foreground">
              Study alongside other learners: share approved links, talk through approaches,
              join challenges, and keep a weekly effort streak. Leaderboards are opt-in and
              never show your email or full name.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" className="gap-1 px-3 py-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-success" />
              Points are server-validated
            </Badge>
            <Badge variant="outline" className="gap-1 px-3 py-1.5">
              <Lock className="h-3.5 w-3.5 text-primary" />
              Opt-in leaderboard
            </Badge>
          </div>
        </div>

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="ml-auto text-success/70 hover:text-success"
              aria-label="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-destructive">
                  Could not load Community
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void loadCommunity()} className="gap-1.5">
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {!error && stats && (
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'This week',
                value: `${stats.weeklyPoints} pts`,
                hint: 'Effort points earned this week',
                icon: Zap,
                tone: 'text-primary bg-primary/10',
              },
              {
                label: 'All time',
                value: `${stats.totalPoints} pts`,
                hint: stats.effortLevel,
                icon: Trophy,
                tone: 'text-warning bg-warning/10',
              },
              {
                label: 'Performance',
                value:
                  stats.performanceScore === null
                    ? 'Unrated'
                    : `${stats.performanceScore}%`,
                hint: stats.performanceLevel,
                icon: Target,
                tone: 'text-chart-2 bg-chart-2/10',
              },
              {
                label: 'Community',
                value: `${channels.length} channels`,
                hint: `${approvedCount} approved resources`,
                icon: Users,
                tone: 'text-chart-4 bg-chart-4/10',
              },
            ].map((item) => (
              <Card key={item.label}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">{item.label}</p>
                      <p className="mt-1 text-xl font-bold">{item.value}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{item.hint}</p>
                    </div>
                    <div className={cn('rounded-lg p-2', item.tone)}>
                      <item.icon className="h-4 w-4" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {!error && stats && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">
              <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="mb-4 w-full justify-start overflow-x-auto">
                  <TabsTrigger value="overview" className="gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    Overview
                  </TabsTrigger>
                  <TabsTrigger value="chat" className="gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Chat
                  </TabsTrigger>
                  <TabsTrigger value="resources" className="gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    Resources
                  </TabsTrigger>
                  <TabsTrigger value="challenges" className="gap-1.5">
                    <Trophy className="h-3.5 w-3.5" />
                    Challenges
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-4">
                  <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-background to-chart-2/5">
                    <CardContent className="p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                          <Users className="h-7 w-7" />
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-bold">
                            Welcome{fullName ? `, ${fullName.split(' ')[0]}` : ''}. Learn in public,
                            keep it kind.
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Your handle is <span className="font-semibold text-foreground">@{profile?.handle ?? 'learner'}</span>.
                            Emails and full names stay private.
                          </p>
                        </div>
                        <Button onClick={() => setTab('chat')} className="shrink-0 gap-1.5">
                          Open chat
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="mt-5 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-lg border border-border/60 bg-background/70 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Momentum
                          </p>
                          <p className="mt-1 text-sm font-semibold">{stats.weeklyPoints} pts this week</p>
                          <Progress value={myLevel.percent} className="mt-2 h-1.5" />
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {myLevel.next
                              ? `${myLevel.remaining} pts to ${myLevel.next}`
                              : 'Top effort level reached'}
                          </p>
                        </div>
                        <div className="rounded-lg border border-border/60 bg-background/70 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Next challenge
                          </p>
                          {challenges[0] ? (
                            <>
                              <p className="mt-1 line-clamp-2 text-sm font-semibold">
                                {challenges[0].title}
                              </p>
                              <button
                                type="button"
                                onClick={() => setTab('challenges')}
                                className="mt-1 text-[11px] font-medium text-primary hover:underline"
                              >
                                View challenge →
                              </button>
                            </>
                          ) : (
                            <p className="mt-1 text-sm text-muted-foreground">
                              No challenge published yet.
                            </p>
                          )}
                        </div>
                        <div className="rounded-lg border border-border/60 bg-background/70 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Your focus
                          </p>
                          <p className="mt-1 text-sm font-semibold">
                            {stats.performanceScore === null
                              ? 'Practice to unlock a performance level'
                              : `${stats.performanceLevel} · ${stats.performanceScore}%`}
                          </p>
                          <button
                            type="button"
                            onClick={() => setTab('resources')}
                            className="mt-1 text-[11px] font-medium text-primary hover:underline"
                          >
                            Find a resource →
                          </button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="grid gap-4 xl:grid-cols-2">
                    <Card>
                      <CardContent className="p-5">
                        <div className="mb-4 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Trophy className="h-4 w-4 text-warning" />
                            <h2 className="text-sm font-bold">Weekly leaderboard</h2>
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            Opt-in
                          </Badge>
                        </div>
                        <LeaderboardList
                          entries={leaderboard}
                          optedIn={profile?.leaderboardOptIn ?? false}
                          onJoin={() => void toggleLeaderboard(true)}
                        />
                      </CardContent>
                    </Card>

                    <Card>
                      <CardContent className="p-5">
                        <div className="mb-3 flex items-center gap-2">
                          <Zap className="h-4 w-4 text-primary" />
                          <h2 className="text-sm font-bold">How points work</h2>
                        </div>
                        <p className="mb-3 text-xs text-muted-foreground">
                          Points come from real actions and are validated by the database, not
                          typed in by the browser.
                        </p>
                        <div className="space-y-1.5">
                          {POINT_RULES.slice(0, 6).map((rule) => (
                            <div
                              key={rule.action}
                              className="flex items-center justify-between gap-2 rounded-md border border-border/40 px-2.5 py-1.5"
                            >
                              <div>
                                <p className="text-xs font-medium">{rule.action}</p>
                                <p className="text-[10px] text-muted-foreground">{rule.note}</p>
                              </div>
                              <span className="shrink-0 text-xs font-bold text-primary">
                                +{rule.points}
                              </span>
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[10px] text-muted-foreground">
                          Full ledger: daily check-in, MCQs, flashcards, mock tests, DSA,
                          messages, approved resources, and challenges.
                        </p>
                      </CardContent>
                    </Card>
                  </div>

                  <Card>
                    <CardContent className="p-5">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-4 w-4 text-chart-2" />
                          <h2 className="text-sm font-bold">Recently approved resources</h2>
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => setTab('resources')}>
                          Browse all
                        </Button>
                      </div>
                      {recentResources.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-border/60 p-4 text-xs text-muted-foreground">
                          No approved links yet. Submit a resource for review and be the first
                          contributor.
                        </p>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-3">
                          {recentResources.map((resource) => (
                            <a
                              key={resource.id}
                              href={resource.url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="group rounded-lg border border-border/60 p-3 transition-colors hover:bg-muted/40"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <Badge variant="secondary" className="text-[10px]">
                                  {resource.subject}
                                </Badge>
                                <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                              </div>
                              <p className="mt-2 line-clamp-2 text-sm font-semibold group-hover:text-primary">
                                {resource.title}
                              </p>
                              <p className="mt-1 text-[10px] text-muted-foreground">
                                {hostname(resource.url)}
                              </p>
                            </a>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="chat">
                  <Card>
                    <CardContent className="p-0">
                      <div className="grid min-h-[560px] md:grid-cols-[240px_minmax(0,1fr)]">
                        <div className="flex flex-col border-b border-border/60 md:border-b-0 md:border-r">
                          <div className="border-b border-border/60 p-2">
                            <div className="flex items-center justify-between px-1.5 py-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                Communities
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {communities.length + 1}
                              </span>
                            </div>
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => void selectCommunity(null)}
                                className={cn(
                                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                                  activeCommunityId === null
                                    ? 'bg-primary/10 font-semibold text-primary'
                                    : 'hover:bg-muted/60'
                                )}
                              >
                                <Globe2 className="h-4 w-4 shrink-0" />
                                <span className="min-w-0 flex-1 truncate">ExamMind Community</span>
                                <Badge variant="outline" className="px-1 py-0 text-[9px]">
                                  Public
                                </Badge>
                              </button>
                              {communities.map((community) => (
                                <button
                                  key={community.id}
                                  type="button"
                                  onClick={() => void selectCommunity(community.id)}
                                  className={cn(
                                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                                    activeCommunityId === community.id
                                      ? 'bg-primary/10 font-semibold text-primary'
                                      : 'hover:bg-muted/60'
                                  )}
                                >
                                  {community.role === 'owner' ? (
                                    <Crown className="h-4 w-4 shrink-0 text-warning" />
                                  ) : (
                                    <Users className="h-4 w-4 shrink-0" />
                                  )}
                                  <span className="min-w-0 flex-1 truncate">{community.name}</span>
                                  <span className="shrink-0 text-[9px] text-muted-foreground">
                                    {community.memberCount}
                                  </span>
                                </button>
                              ))}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1 px-2 text-[11px]"
                                onClick={() => {
                                  setCommunityFormError(null);
                                  setCommunityDialog('create');
                                }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Create
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1 px-2 text-[11px]"
                                onClick={() => {
                                  setCommunityFormError(null);
                                  setCommunityDialog('join');
                                }}
                              >
                                <LogIn className="h-3.5 w-3.5" />
                                Join
                              </Button>
                            </div>
                          </div>

                          {activeCommunity && (
                            <div className="border-b border-border/60 bg-muted/20 p-2.5">
                              <div className="flex items-center justify-between gap-1">
                                <p className="truncate text-[11px] font-semibold">
                                  {activeCommunity.name}
                                </p>
                                {activeCommunity.role === 'owner' && (
                                  <Badge className="gap-0.5 px-1 py-0 text-[9px]">
                                    <Crown className="h-2.5 w-2.5" />
                                    Owner
                                  </Badge>
                                )}
                              </div>
                              <div className="mt-1.5 flex items-center gap-1">
                                <code className="flex-1 rounded-md border border-border/60 bg-background px-2 py-1 text-center text-[11px] font-bold tracking-widest">
                                  {activeCommunity.inviteCode}
                                </code>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 shrink-0"
                                  onClick={() => void copyInvite()}
                                  aria-label="Copy invite code"
                                  title="Copy invite code"
                                >
                                  {copiedInvite ? (
                                    <Check className="h-3.5 w-3.5 text-success" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {activeCommunity.role === 'owner' ? (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 px-1.5 text-[10px]"
                                      disabled={communityBusy}
                                      onClick={() => void rotateInvite()}
                                    >
                                      New code
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 gap-0.5 px-1.5 text-[10px] text-destructive hover:text-destructive"
                                      disabled={communityBusy}
                                      onClick={() => void handleDeleteCommunity()}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 gap-0.5 px-1.5 text-[10px]"
                                    disabled={communityBusy}
                                    onClick={() => void handleLeaveCommunity()}
                                  >
                                    <UserMinus className="h-3 w-3" />
                                    Leave
                                  </Button>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="flex-1 p-2">
                            <p className="px-1.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                              Channels
                            </p>
                            {channelsLoading ? (
                              <div className="flex justify-center py-4">
                                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                              </div>
                            ) : channels.length === 0 ? (
                              <p className="px-2 py-3 text-[11px] text-muted-foreground">
                                No channels yet.
                              </p>
                            ) : (
                              <div className="space-y-0.5">
                                {channels.map((channel) => (
                                  <button
                                    key={channel.id}
                                    type="button"
                                    onClick={() => setActiveChannelId(channel.id)}
                                    className={cn(
                                      'w-full rounded-lg px-2.5 py-2 text-left transition-colors',
                                      activeChannelId === channel.id
                                        ? 'bg-primary/10 text-primary'
                                        : 'hover:bg-muted/60'
                                    )}
                                  >
                                    <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                                      <Hash className="h-3.5 w-3.5" />
                                      {channel.name}
                                    </span>
                                    <span className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">
                                      {channel.description}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="m-2 mt-0 rounded-lg border border-border/50 bg-muted/20 p-2.5">
                            <p className="flex items-center gap-1 text-[10px] font-semibold">
                              <Lock className="h-3 w-3" />
                              Kindness first
                            </p>
                            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                              No full solutions to active challenges, no spam, and no personal
                              information. Messages are rate-limited to 5 per minute.
                            </p>
                          </div>
                        </div>

                        <div className="flex min-h-[520px] flex-col">
                          <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-sm font-bold">
                                <Hash className="h-4 w-4 text-primary" />
                                {activeChannel?.name ?? 'Channel'}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {activeChannel?.description}
                              </p>
                            </div>
                            <Badge variant="outline" className="shrink-0 gap-1 text-[10px]">
                              <Globe2 className="h-3 w-3" />
                              Real time
                            </Badge>
                          </div>

                          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                            {messagesLoading && messages.length === 0 && (
                              <div className="flex justify-center py-8">
                                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                              </div>
                            )}
                            {!messagesLoading && messages.length === 0 && (
                              <div className="rounded-lg border border-dashed border-border/60 p-6 text-center">
                                <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
                                <p className="mt-2 text-sm font-semibold">Start the conversation</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Say hello, share what you are studying, or ask a study question.
                                </p>
                              </div>
                            )}
                            {messages.map((message) => {
                              const mine = message.userId === user?.id;
                              return (
                                <div
                                  key={message.id}
                                  className={cn('flex gap-2.5', mine && 'flex-row-reverse')}
                                >
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                                    {initials(message.handle)}
                                  </div>
                                  <div
                                    className={cn(
                                      'max-w-[80%] rounded-xl border px-3 py-2',
                                      mine
                                        ? 'border-primary/20 bg-primary/10'
                                        : 'border-border/60 bg-muted/20'
                                    )}
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-semibold">
                                        @{message.handle}
                                      </span>
                                      {mine && (
                                        <Badge variant="outline" className="px-1 py-0 text-[9px]">
                                          You
                                        </Badge>
                                      )}
                                      <span className="text-[9px] text-muted-foreground">
                                        {relativeDate(message.createdAt)}
                                      </span>
                                    </div>
                                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
                                      {message.body}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                            <div ref={messagesEndRef} />
                          </div>

                          <div className="border-t border-border/60 p-3">
                            {messageError && (
                              <p className="mb-2 flex items-start gap-1.5 text-xs text-destructive">
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                {messageError}
                              </p>
                            )}
                            <div className="flex items-end gap-2">
                              <Textarea
                                value={composer}
                                onChange={(event) => setComposer(event.target.value)}
                                onKeyDown={handleComposerKeyDown}
                                maxLength={2000}
                                rows={2}
                                placeholder="Write a message… Enter to send, Shift+Enter for a new line."
                                className="min-h-[44px] resize-none text-sm"
                                aria-label="Community message"
                              />
                              <Button
                                onClick={() => void handleSendMessage()}
                                disabled={sending || !composer.trim() || !activeChannelId}
                                className="h-[44px] shrink-0 gap-1.5"
                              >
                                {sending ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Send className="h-4 w-4" />
                                )}
                                Send
                              </Button>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                              <span>5 messages per 60 seconds · be kind and stay on topic</span>
                              <span>{composer.length}/2000</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="resources" className="space-y-4">
                  <Card>
                    <CardContent className="p-4">
                      <div className="grid gap-2 md:grid-cols-[1fr_170px_170px_auto]">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            value={resourceQuery}
                            onChange={(event) => setResourceQuery(event.target.value)}
                            placeholder="Search approved resources…"
                            className="pl-9"
                            aria-label="Search community resources"
                          />
                        </div>
                        <select
                          value={resourceStatus}
                          onChange={(event) =>
                            setResourceStatus(
                              event.target.value as CommunityResourceStatus | 'all'
                            )
                          }
                          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                          aria-label="Filter resources by status"
                        >
                          <option value="approved">Approved</option>
                          <option value="all">All visible</option>
                          <option value="pending">
                            {isAdmin ? 'Pending review' : 'My pending'}
                          </option>
                          <option value="rejected">Rejected</option>
                        </select>
                        <select
                          value={resourceSubject}
                          onChange={(event) => setResourceSubject(event.target.value)}
                          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                          aria-label="Filter resources by subject"
                        >
                          <option value="">All subjects</option>
                          {subjects.map((subject) => (
                            <option key={subject} value={subject}>
                              {subject}
                            </option>
                          ))}
                        </select>
                        <Button onClick={openCreateResource} className="gap-1.5">
                          <Plus className="h-4 w-4" />
                          Share a link
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {resourcesLoading ? (
                          <span className="inline-flex items-center gap-1">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Loading resources…
                          </span>
                        ) : (
                          `${resources.length} resource${resources.length === 1 ? '' : 's'} visible`
                        )}
                        {isAdmin && ' · Admins can review pending submissions from here'}
                      </p>
                    </CardContent>
                  </Card>

                  {resources.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                        <BookOpen className="mb-3 h-8 w-8 text-muted-foreground" />
                        <p className="text-sm font-semibold">No resources in this view</p>
                        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                          Share a course, article, video, or notes link. Every submission is
                          reviewed by an admin before it becomes visible to everyone.
                        </p>
                        <Button onClick={openCreateResource} variant="outline" className="mt-4 gap-1.5">
                          <Plus className="h-4 w-4" />
                          Submit the first link
                        </Button>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {resources.map((resource) => {
                        const own = resource.ownerId === user?.id;
                        return (
                          <Card key={resource.id} className="flex flex-col">
                            <CardContent className="flex flex-1 flex-col p-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="outline" className={cn('text-[10px]', STATUS_STYLES[resource.status])}>
                                  {resource.status === 'pending'
                                    ? 'Pending review'
                                    : resource.status === 'approved'
                                      ? 'Approved'
                                      : 'Rejected'}
                                </Badge>
                                <Badge variant="secondary" className="text-[10px]">
                                  {resource.subject}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  v{resource.currentVersion}
                                </Badge>
                                {resource.reviewedAt && (
                                  <span className="text-[10px] text-muted-foreground">
                                    reviewed {relativeDate(resource.reviewedAt)}
                                  </span>
                                )}
                              </div>
                              <a
                                href={resource.url}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="mt-2 flex items-start gap-1.5 text-base font-semibold leading-snug hover:text-primary"
                              >
                                <span className="line-clamp-2">{resource.title}</span>
                                <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0" />
                              </a>
                              {resource.description && (
                                <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                                  {resource.description}
                                </p>
                              )}
                              <div className="mt-auto pt-3">
                                <p className="text-[10px] text-muted-foreground">
                                  {hostname(resource.url)} · @{resource.ownerHandle ?? 'learner'} ·{' '}
                                  {shortDate(resource.createdAt)}
                                </p>
                                {resource.reviewNote && (
                                  <p className="mt-1.5 rounded-md bg-muted/40 px-2 py-1.5 text-[10px] text-muted-foreground">
                                    <span className="font-semibold">Review note:</span>{' '}
                                    {resource.reviewNote}
                                  </p>
                                )}
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {own && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2 text-[10px]"
                                      onClick={() => openEditResource(resource)}
                                    >
                                      Edit
                                    </Button>
                                  )}
                                  {own && resource.status !== 'approved' && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 gap-1 px-2 text-[10px] text-destructive hover:text-destructive"
                                      onClick={() => void handleDeleteResource(resource)}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </Button>
                                  )}
                                  {isAdmin && resource.status === 'pending' && (
                                    <Button
                                      size="sm"
                                      className="h-7 gap-1 px-2 text-[10px]"
                                      onClick={() => {
                                        setReviewTarget(resource);
                                        setReviewNote('');
                                      }}
                                    >
                                      <ShieldCheck className="h-3 w-3" />
                                      Review
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="challenges" className="space-y-4">
                  <Card>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold">Weekly community challenges</p>
                        <p className="text-xs text-muted-foreground">
                          Submit a link or notes for review. Approved entries earn the challenge
                          points.
                        </p>
                      </div>
                      {isAdmin && (
                        <Button
                          onClick={() => {
                            const now = new Date();
                            const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
                              .toISOString()
                              .slice(0, 16);
                            setChallengeForm({
                              title: '',
                              description: '',
                              difficulty: 'medium',
                              points: 20,
                              startsAt: local,
                              endsAt: '',
                            });
                            setChallengeError(null);
                            setChallengeDialogOpen(true);
                          }}
                          className="shrink-0 gap-1.5"
                        >
                          <Plus className="h-4 w-4" />
                          Create challenge
                        </Button>
                      )}
                    </CardContent>
                  </Card>

                  {challenges.length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                        <Trophy className="mb-3 h-8 w-8 text-muted-foreground" />
                        <p className="text-sm font-semibold">No challenges yet</p>
                        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                          {isAdmin
                            ? 'Create a challenge for the community. Members can join and submit a solution link for review.'
                            : 'An admin has not published a challenge yet. Keep practicing and check back soon.'}
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {challenges.map((challenge) => {
                        const state = challengeState(challenge);
                        const entry = challenge.myEntry;
                        return (
                          <Card key={challenge.id} className={cn(!state.open && 'opacity-90')}>
                            <CardContent className="p-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'text-[10px]',
                                    challenge.difficulty === 'easy'
                                      ? 'border-transparent bg-success/10 text-success'
                                      : challenge.difficulty === 'hard'
                                        ? 'border-transparent bg-destructive/10 text-destructive'
                                        : 'border-transparent bg-warning/10 text-warning'
                                  )}
                                >
                                  {challenge.difficulty}
                                </Badge>
                                <Badge variant="secondary" className="text-[10px]">
                                  {challenge.points} pts
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {state.label}
                                </Badge>
                                {entry && (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[10px]',
                                      entry.status === 'approved'
                                        ? 'border-transparent bg-success/10 text-success'
                                        : entry.status === 'rejected'
                                          ? 'border-transparent bg-destructive/10 text-destructive'
                                          : 'border-transparent bg-primary/10 text-primary'
                                    )}
                                  >
                                    {entry.status === 'submitted'
                                      ? 'Awaiting review'
                                      : entry.status === 'joined'
                                        ? 'Joined'
                                        : entry.status}
                                  </Badge>
                                )}
                              </div>
                              <h3 className="mt-2 text-base font-semibold">{challenge.title}</h3>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                                {challenge.description}
                              </p>
                              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <Clock3 className="h-3 w-3" />
                                  {shortDate(challenge.startsAt)}
                                  {challenge.endsAt ? ` → ${shortDate(challenge.endsAt)}` : ' (no end date)'}
                                </span>
                                {entry?.submittedAt && (
                                  <span>Submitted {relativeDate(entry.submittedAt)}</span>
                                )}
                              </p>
                              {entry?.reviewNote && (
                                <p className="mt-2 rounded-md bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                                  <span className="font-semibold">Review note:</span> {entry.reviewNote}
                                </p>
                              )}
                              <div className="mt-3 flex flex-wrap gap-2">
                                {!entry && state.open && (
                                  <Button
                                    size="sm"
                                    onClick={() => void handleJoinChallenge(challenge)}
                                    disabled={joiningId === challenge.id}
                                    className="gap-1.5"
                                  >
                                    {joiningId === challenge.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Target className="h-3.5 w-3.5" />
                                    )}
                                    Join challenge
                                  </Button>
                                )}
                                {entry && entry.status !== 'approved' && state.open && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openSubmitChallenge(challenge)}
                                    className="gap-1.5"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    {entry.status === 'submitted'
                                      ? 'Update submission'
                                      : entry.status === 'rejected'
                                        ? 'Resubmit'
                                        : 'Submit solution'}
                                  </Button>
                                )}
                                {entry?.status === 'approved' && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Challenge complete
                                  </span>
                                )}
                                {isAdmin && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => void openEntries(challenge)}
                                    className="gap-1.5"
                                  >
                                    <Users className="h-3.5 w-3.5" />
                                    Review submissions
                                  </Button>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            <aside className="space-y-4">
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                      {initials(profile?.handle ?? 'learner')}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">@{profile?.handle ?? 'learner'}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {stats?.effortLevel ?? 'Newcomer'} · {stats?.totalPoints ?? 0} points
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{myLevel.level}</span>
                      <span>{myLevel.next ? `${myLevel.remaining} pts to ${myLevel.next}` : 'Max level'}</span>
                    </div>
                    <Progress value={myLevel.percent} className="mt-1.5 h-2" />
                  </div>

                  <form onSubmit={handleProfileSubmit} className="mt-4 space-y-3">
                    <div>
                      <Label htmlFor="community-handle" className="text-xs">
                        Public handle
                      </Label>
                      <Input
                        id="community-handle"
                        value={profileForm.handle}
                        onChange={(event) =>
                          setProfileForm((current) => ({
                            ...current,
                            handle: event.target.value.toLowerCase(),
                          }))
                        }
                        placeholder="e.g. danish_codes"
                        maxLength={24}
                        className="mt-1 font-mono text-sm"
                      />
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        3–24 lowercase letters, numbers, or underscores.
                      </p>
                    </div>
                    <div>
                      <Label htmlFor="community-bio" className="text-xs">
                        Short bio
                      </Label>
                      <Textarea
                        id="community-bio"
                        value={profileForm.bio}
                        onChange={(event) =>
                          setProfileForm((current) => ({
                            ...current,
                            bio: event.target.value,
                          }))
                        }
                        maxLength={280}
                        rows={3}
                        placeholder="What are you studying this month?"
                        className="mt-1 text-sm"
                      />
                      <p className="mt-1 text-right text-[10px] text-muted-foreground">
                        {profileForm.bio.length}/280
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 px-3 py-2">
                      <div>
                        <p className="text-xs font-medium">Weekly leaderboard</p>
                        <p className="text-[10px] text-muted-foreground">
                          Show my handle and weekly points
                        </p>
                      </div>
                      <Switch
                        checked={profileForm.leaderboardOptIn}
                        onCheckedChange={(checked) => void toggleLeaderboard(checked)}
                        aria-label="Show me on the weekly leaderboard"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 px-3 py-2">
                      <div>
                        <p className="text-xs font-medium">Activity visibility</p>
                        <p className="text-[10px] text-muted-foreground">
                          Let others see community activity
                        </p>
                      </div>
                      <Switch
                        checked={profileForm.showActivity}
                        onCheckedChange={(checked) =>
                          setProfileForm((current) => ({
                            ...current,
                            showActivity: checked,
                          }))
                        }
                        aria-label="Show my community activity"
                      />
                    </div>
                    {profileError && (
                      <p className="flex items-start gap-1.5 text-xs text-destructive">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {profileError}
                      </p>
                    )}
                    <Button type="submit" disabled={savingProfile} className="w-full gap-1.5">
                      {savingProfile ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      Save profile
                    </Button>
                  </form>

                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-border/50 bg-muted/20 p-2.5">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <p className="text-[10px] leading-relaxed text-muted-foreground">
                      Your email and full name are never returned by community APIs. The
                      leaderboard is opt-in and shows handles only.
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-warning" />
                    <h2 className="text-sm font-bold">Top this week</h2>
                  </div>
                  <LeaderboardList
                    entries={leaderboard.slice(0, 5)}
                    optedIn={profile?.leaderboardOptIn ?? false}
                    onJoin={() => void toggleLeaderboard(true)}
                    compact
                  />
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <Star className="h-4 w-4 text-chart-5" />
                    <h2 className="text-sm font-bold">Community values</h2>
                  </div>
                  <ul className="space-y-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    <li>• Help with the approach, not the full answer.</li>
                    <li>• Cite the resource when you share a link.</li>
                    <li>• Keep challenges and chat free of personal data.</li>
                    <li>• Report problems to an admin instead of arguing.</li>
                  </ul>
                </CardContent>
              </Card>
            </aside>
          </div>
        )}
      </main>

      <Dialog open={resourceDialogOpen} onOpenChange={setResourceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingResource ? 'Edit resource' : 'Share a study resource'}</DialogTitle>
            <DialogDescription>
              Links are reviewed by an admin before they appear for everyone. Editing content
              creates a new version and returns the resource to pending review.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResourceSubmit} className="space-y-3">
            <div>
              <Label htmlFor="resource-title">Title</Label>
              <Input
                id="resource-title"
                value={resourceForm.title}
                onChange={(event) =>
                  setResourceForm((current) => ({ ...current, title: event.target.value }))
                }
                maxLength={200}
                required
              />
            </div>
            <div>
              <Label htmlFor="resource-url">http(s) link</Label>
              <Input
                id="resource-url"
                value={resourceForm.url}
                onChange={(event) =>
                  setResourceForm((current) => ({ ...current, url: event.target.value }))
                }
                placeholder="https://…"
                maxLength={2000}
                required
              />
            </div>
            <div>
              <Label htmlFor="resource-subject">Subject</Label>
              <Input
                id="resource-subject"
                value={resourceForm.subject}
                onChange={(event) =>
                  setResourceForm((current) => ({ ...current, subject: event.target.value }))
                }
                maxLength={80}
                placeholder="e.g. Operating Systems"
              />
            </div>
            <div>
              <Label htmlFor="resource-description">Why is it useful?</Label>
              <Textarea
                id="resource-description"
                value={resourceForm.description}
                onChange={(event) =>
                  setResourceForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                maxLength={2000}
                rows={3}
              />
            </div>
            {resourceFormError && (
              <p className="flex items-start gap-1.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {resourceFormError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResourceDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={resourceSaving} className="gap-1.5">
                {resourceSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingResource ? 'Save changes' : 'Submit for review'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(open) => !open && setReviewTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review resource</DialogTitle>
            <DialogDescription>
              Approve only links that are safe, relevant, and correctly labelled.
            </DialogDescription>
          </DialogHeader>
          {reviewTarget && (
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
              <p className="text-sm font-semibold">{reviewTarget.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {reviewTarget.subject} · {hostname(reviewTarget.url)} · @
                {reviewTarget.ownerHandle ?? 'learner'}
              </p>
              <a
                href={reviewTarget.url}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Open link
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          <div>
            <Label htmlFor="review-note">Review note (visible to the contributor)</Label>
            <Textarea
              id="review-note"
              value={reviewNote}
              onChange={(event) => setReviewNote(event.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Optional context for the contributor…"
              className="mt-1"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleReviewResource(false)}
              disabled={reviewing}
              className="gap-1.5"
            >
              <ThumbsDown className="h-4 w-4" />
              Reject
            </Button>
            <Button
              type="button"
              onClick={() => void handleReviewResource(true)}
              disabled={reviewing}
              className="gap-1.5"
            >
              {reviewing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ThumbsUp className="h-4 w-4" />
              )}
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={challengeDialogOpen} onOpenChange={setChallengeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a community challenge</DialogTitle>
            <DialogDescription>
              Challenges are visible immediately. Use a realistic end date and keep the task
              solvable in one sitting.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateChallenge} className="space-y-3">
            <div>
              <Label htmlFor="challenge-title">Title</Label>
              <Input
                id="challenge-title"
                value={challengeForm.title}
                onChange={(event) =>
                  setChallengeForm((current) => ({ ...current, title: event.target.value }))
                }
                maxLength={160}
                required
              />
            </div>
            <div>
              <Label htmlFor="challenge-description">Description</Label>
              <Textarea
                id="challenge-description"
                value={challengeForm.description}
                onChange={(event) =>
                  setChallengeForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                maxLength={2000}
                rows={4}
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="challenge-difficulty">Difficulty</Label>
                <select
                  id="challenge-difficulty"
                  value={challengeForm.difficulty}
                  onChange={(event) =>
                    setChallengeForm((current) => ({
                      ...current,
                      difficulty: event.target.value as CommunityChallengeDifficulty,
                    }))
                  }
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div>
                <Label htmlFor="challenge-points">Points (5–100)</Label>
                <Input
                  id="challenge-points"
                  type="number"
                  min={5}
                  max={100}
                  value={challengeForm.points}
                  onChange={(event) =>
                    setChallengeForm((current) => ({
                      ...current,
                      points: Number(event.target.value),
                    }))
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="challenge-start">Starts</Label>
                <Input
                  id="challenge-start"
                  type="datetime-local"
                  value={challengeForm.startsAt}
                  onChange={(event) =>
                    setChallengeForm((current) => ({
                      ...current,
                      startsAt: event.target.value,
                    }))
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="challenge-end">Ends (optional)</Label>
                <Input
                  id="challenge-end"
                  type="datetime-local"
                  value={challengeForm.endsAt}
                  onChange={(event) =>
                    setChallengeForm((current) => ({
                      ...current,
                      endsAt: event.target.value,
                    }))
                  }
                  className="mt-1"
                />
              </div>
            </div>
            {challengeError && (
              <p className="flex items-start gap-1.5 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {challengeError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setChallengeDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={challengeSaving} className="gap-1.5">
                {challengeSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Create challenge
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(submitTarget)} onOpenChange={(open) => !open && setSubmitTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your solution</DialogTitle>
            <DialogDescription>
              Share a public link (for example, a gist or notes page) and a short explanation.
              An admin reviews it before points are awarded.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitSolution} className="space-y-3">
            <div>
              <Label htmlFor="solution-url">Solution link</Label>
              <Input
                id="solution-url"
                value={solutionForm.url}
                onChange={(event) =>
                  setSolutionForm((current) => ({ ...current, url: event.target.value }))
                }
                placeholder="https://…"
                maxLength={2000}
              />
            </div>
            <div>
              <Label htmlFor="solution-notes">Notes</Label>
              <Textarea
                id="solution-notes"
                value={solutionForm.notes}
                onChange={(event) =>
                  setSolutionForm((current) => ({ ...current, notes: event.target.value }))
                }
                maxLength={2000}
                rows={4}
                placeholder="Approach, complexity, edge cases…"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubmitTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingSolution} className="gap-1.5">
                {submittingSolution && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(entriesTarget)} onOpenChange={(open) => !open && setEntriesTarget(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Challenge submissions</DialogTitle>
            <DialogDescription>
              {entriesTarget?.title} · approve only submissions that match the challenge.
            </DialogDescription>
          </DialogHeader>
          {entriesLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/60 p-5 text-center text-xs text-muted-foreground">
              No submissions yet.
            </p>
          ) : (
            <div className="max-h-[50vh] space-y-2 overflow-y-auto">
              {entries.map((entry) => (
                <div key={entry.userId} className="rounded-lg border border-border/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold">@{entry.handle}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {entry.status} · {relativeDate(entry.submittedAt)}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2 text-[10px]"
                        disabled={reviewingEntryKey === `${entry.userId}-reject`}
                        onClick={() => void handleReviewEntry(entry, false)}
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 gap-1 px-2 text-[10px]"
                        disabled={reviewingEntryKey === `${entry.userId}-approve`}
                        onClick={() => void handleReviewEntry(entry, true)}
                      >
                        Approve
                      </Button>
                    </div>
                  </div>
                  {entry.solutionUrl && (
                    <a
                      href={entry.solutionUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      Open solution
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {entry.solutionNotes && (
                    <p className="mt-1 whitespace-pre-wrap text-[11px] text-muted-foreground">
                      {entry.solutionNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntriesTarget(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={communityDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCommunityDialog(null);
            setCommunityFormError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {communityDialog === 'create' ? 'Create a community' : 'Join a community'}
            </DialogTitle>
            <DialogDescription>
              {communityDialog === 'create'
                ? 'Give your study group a name. You will get an invite code to share, plus two starter channels.'
                : 'Enter the invite code your group shared with you.'}
            </DialogDescription>
          </DialogHeader>

          {communityDialog === 'create' ? (
            <form onSubmit={(event) => void handleCreateCommunity(event)} className="space-y-3">
              <div>
                <Label htmlFor="community-name">Name</Label>
                <Input
                  id="community-name"
                  value={communityForm.name}
                  onChange={(event) =>
                    setCommunityForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="e.g. Sem 5 DBMS squad"
                  maxLength={60}
                  autoFocus
                  required
                />
              </div>
              <div>
                <Label htmlFor="community-description">Description (optional)</Label>
                <Textarea
                  id="community-description"
                  value={communityForm.description}
                  onChange={(event) =>
                    setCommunityForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="What is this group for?"
                  maxLength={240}
                  rows={3}
                />
              </div>
              {communityFormError && (
                <p className="flex items-start gap-1.5 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {communityFormError}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCommunityDialog(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={communityBusy} className="gap-1.5">
                  {communityBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Create community
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={(event) => void handleJoinCommunity(event)} className="space-y-3">
              <div>
                <Label htmlFor="community-code">Invite code</Label>
                <Input
                  id="community-code"
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                  placeholder="ABC123"
                  maxLength={12}
                  autoFocus
                  required
                  className="text-center font-mono text-lg tracking-[0.3em]"
                />
              </div>
              {communityFormError && (
                <p className="flex items-start gap-1.5 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {communityFormError}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCommunityDialog(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={communityBusy} className="gap-1.5">
                  {communityBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogIn className="h-4 w-4" />
                  )}
                  Join community
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}

function LeaderboardList({
  entries,
  optedIn,
  onJoin,
  compact = false,
}: {
  entries: LeaderboardEntry[];
  optedIn: boolean;
  onJoin: () => void;
  compact?: boolean;
}) {
  if (!optedIn) {
    return (
      <div className="rounded-lg border border-dashed border-border/60 p-4 text-center">
        <p className="text-xs font-semibold">You are not on the leaderboard</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Opt in to show your handle and weekly points. Your email and full name stay private.
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={onJoin}>
          Join the leaderboard
        </Button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border/60 p-4 text-center text-xs text-muted-foreground">
        No one has earned points this week yet. Your next study action can take the first spot.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {entries.map((entry) => (
        <div
          key={`${entry.rank}-${entry.handle}`}
          className={cn(
            'flex items-center gap-2 rounded-lg border px-2.5 py-2',
            entry.isMe ? 'border-primary/30 bg-primary/5' : 'border-border/40'
          )}
        >
          <span
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
              entry.rank === 1
                ? 'bg-warning/15 text-warning'
                : entry.rank === 2
                  ? 'bg-muted text-muted-foreground'
                  : entry.rank === 3
                    ? 'bg-chart-5/15 text-chart-5'
                    : 'bg-muted/50 text-muted-foreground'
            )}
          >
            {entry.rank}
          </span>
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[9px] font-bold text-primary">
            {initials(entry.handle)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">
              @{entry.handle}
              {entry.isMe && (
                <span className="ml-1 text-[9px] font-medium text-primary">you</span>
              )}
            </p>
            {!compact && (
              <p className="text-[10px] text-muted-foreground">
                {entry.effortLevel} · {entry.performanceLevel}
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs font-bold">{entry.weeklyPoints} pts</p>
            {!compact && (
              <p className="text-[10px] text-muted-foreground">{entry.totalPoints} all time</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
