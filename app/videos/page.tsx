'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Heart,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getVideoRecommendations } from '@/lib/api';
import type { VideoSearchResult } from '@/lib/types';
import { cn } from '@/lib/utils';

interface WatchVideo {
  id: string; // YouTube video id
  title: string;
  channel: string;
  topic: string;
  curated?: boolean;
}

/** Curated picks in the HackerTube spirit: talks HN keeps recommending. */
const CURATED: WatchVideo[] = [
  { id: 'VMj-3S1tku0', title: 'The spelled-out intro to neural networks and backpropagation: building micrograd', channel: 'Andrej Karpathy', topic: 'Machine learning', curated: true },
  { id: 'fNk_zzaMoSs', title: 'Vectors | Chapter 1, Essence of linear algebra', channel: '3Blue1Brown', topic: 'Mathematics', curated: true },
  { id: 'Unzc731iCUY', title: 'How to Speak', channel: 'MIT OpenCourseWare', topic: 'Communication', curated: true },
  { id: 'NGFhc8R_uO4', title: 'Indistinguishable From Magic: Manufacturing Modern Computer Chips', channel: 'Andor Gafotas', topic: 'Hardware', curated: true },
  { id: 'FITJMJjASUs', title: 'Ruby Conf 12 - Y Not - Adventures in Functional Programming', channel: 'Confreaks', topic: 'Programming', curated: true },
  { id: 'rfscVS0vtbw', title: 'Learn Python - Full Course for Beginners', channel: 'freeCodeCamp.org', topic: 'Programming', curated: true },
  { id: 'PkZNo7MFNFg', title: 'JavaScript Full Course for Beginners', channel: 'freeCodeCamp.org', topic: 'Programming', curated: true },
];

function extractYouTubeId(raw: string): string | null {
  const value = raw.trim();
  const patterns = [
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return null;
}

interface WatchStore {
  liked: string[];
  later: string[];
  custom: WatchVideo[];
}

const STORE_PREFIX = 'exammind.watch.v1:';

function readStore(userKey: string): WatchStore {
  const empty: WatchStore = { liked: [], later: [], custom: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(`${STORE_PREFIX}${userKey}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<WatchStore>;
    return {
      liked: Array.isArray(parsed.liked) ? parsed.liked : [],
      later: Array.isArray(parsed.later) ? parsed.later : [],
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
    };
  } catch {
    return empty;
  }
}

function writeStore(userKey: string, store: WatchStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORE_PREFIX}${userKey}`, JSON.stringify(store));
  } catch {
    // Storage full/blocked; the player still works for this visit.
  }
}

export default function VideosPage() {
  const { user } = useAuth();
  const userKey = user?.id ?? 'guest';

  const [playing, setPlaying] = useState<WatchVideo>(CURATED[0]);
  const [store, setStore] = useState<WatchStore>({ liked: [], later: [], custom: [] });
  const [filterTopic, setFilterTopic] = useState('All');
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [topic, setTopic] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<VideoSearchResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    setStore(readStore(userKey));
  }, [userKey]);

  const persist = (next: WatchStore) => {
    setStore(next);
    writeStore(userKey, next);
  };

  const allVideos = useMemo(() => [...store.custom, ...CURATED], [store.custom]);
  const topics = useMemo(
    () => ['All', ...Array.from(new Set(allVideos.map((v) => v.topic)))],
    [allVideos]
  );
  const visible = filterTopic === 'All' ? allVideos : allVideos.filter((v) => v.topic === filterTopic);

  const toggleIn = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const addCustom = () => {
    setUrlError(null);
    setNotice(null);
    const id = extractYouTubeId(urlInput);
    if (!id) {
      setUrlError('Paste a valid YouTube link (watch, youtu.be, shorts or embed) or an 11-character video ID.');
      return;
    }
    if (allVideos.some((v) => v.id === id)) {
      setUrlError('That video is already in your library.');
      return;
    }
    const video: WatchVideo = {
      id,
      title: titleInput.trim() || 'My saved video',
      channel: 'Added by you',
      topic: 'My library',
    };
    persist({ ...store, custom: [video, ...store.custom] });
    setPlaying(video);
    setUrlInput('');
    setTitleInput('');
    setNotice('Added — it is playing above and saved in your library.');
  };

  const removeCustom = (id: string) => {
    persist({
      liked: store.liked.filter((x) => x !== id),
      later: store.later.filter((x) => x !== id),
      custom: store.custom.filter((v) => v.id !== id),
    });
    if (playing.id === id) setPlaying(CURATED[0]);
  };

  const handleTopicSearch = async () => {
    if (!topic.trim()) return;
    setSearchLoading(true);
    setSearchError(null);
    setSearchResult(null);
    try {
      setSearchResult(await getVideoRecommendations(topic));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not build search links.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <Video className="h-8 w-8 text-primary" />
            Watch &amp; Learn
          </h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Videos play <b>inside ExamMind</b> — no leaving the app. A curated shelf of talks and
            lectures that learners keep recommending (HackerTube-style), plus your own saved videos.
          </p>
        </div>

        {/* In-page player */}
        <Card className="mb-6 overflow-hidden border-border/60">
          <div className="aspect-video w-full bg-black">
            <iframe
              key={playing.id}
              src={`https://www.youtube-nocookie.com/embed/${playing.id}?rel=0&modestbranding=1&autoplay=1`}
              title={playing.title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">{playing.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {playing.channel} · {playing.topic}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  variant={store.liked.includes(playing.id) ? 'default' : 'outline'}
                  size="sm"
                  className="gap-1.5"
                  onClick={() => persist({ ...store, liked: toggleIn(store.liked, playing.id) })}
                >
                  <Heart className={cn('h-3.5 w-3.5', store.liked.includes(playing.id) && 'fill-current')} />
                  {store.liked.includes(playing.id) ? 'Liked' : 'Like'}
                </Button>
                <Button
                  variant={store.later.includes(playing.id) ? 'default' : 'outline'}
                  size="sm"
                  className="gap-1.5"
                  onClick={() => persist({ ...store, later: toggleIn(store.later, playing.id) })}
                >
                  {store.later.includes(playing.id) ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                  Watch later
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Add your own video */}
        <Card className="mb-6 border-primary/20 bg-primary/5">
          <CardContent className="space-y-3 p-4">
            <p className="text-sm font-semibold">Add a YouTube video to your library</p>
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <div>
                <Label htmlFor="watch-url">YouTube link or ID</Label>
                <Input
                  id="watch-url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=…"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="watch-title">Title (optional)</Label>
                <Input
                  id="watch-title"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Give it a name you'll remember"
                  className="mt-1"
                />
              </div>
              <div className="flex items-end">
                <Button onClick={addCustom} className="gap-1.5">
                  <Plus className="h-4 w-4" /> Add &amp; play
                </Button>
              </div>
            </div>
            {urlError && <p className="text-xs text-destructive">{urlError}</p>}
            {notice && <p className="text-xs text-success">{notice}</p>}
            <p className="text-[11px] text-muted-foreground">
              The video embeds and plays right here; liking and watch-later are saved in this browser for your account.
            </p>
          </CardContent>
        </Card>

        {/* Topic filter */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {topics.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterTopic(t)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                filterTopic === t
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-muted-foreground hover:bg-muted'
              )}
            >
              {t}
            </button>
          ))}
          {store.liked.length > 0 && (
            <Badge variant="outline" className="ml-2 self-center text-[11px]">
              <Heart className="mr-1 h-3 w-3 fill-current" /> {store.liked.length} liked
            </Badge>
          )}
        </div>

        {/* Shelf */}
        <div className="mb-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((video) => {
            const isPlaying = playing.id === video.id;
            const custom = store.custom.some((v) => v.id === video.id);
            return (
              <Card key={video.id} className={cn('overflow-hidden border-border/60', isPlaying && 'border-primary')}>
                <button type="button" className="relative block w-full text-left" onClick={() => setPlaying(video)} aria-label={`Play ${video.title}`}>
                  <img
                    src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                    alt=""
                    className="aspect-video w-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    </span>
                  </span>
                  {isPlaying && (
                    <Badge className="absolute left-2 top-2 text-[10px]">Now playing</Badge>
                  )}
                </button>
                <CardContent className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-semibold leading-snug">{video.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {video.channel} · {video.topic}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={store.liked.includes(video.id) ? 'Unlike' : 'Like'}
                        onClick={() => persist({ ...store, liked: toggleIn(store.liked, video.id) })}
                      >
                        <Heart className={cn('h-4 w-4', store.liked.includes(video.id) && 'fill-destructive text-destructive')} />
                      </Button>
                      {custom && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          aria-label="Remove from library"
                          onClick={() => removeCustom(video.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Topic search links (kept from the original videos page) */}
        <div className="border-t border-border pt-8">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
            <Search className="h-5 w-5 text-primary" /> Find more by topic
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Open a topic search on YouTube, Khan Academy, NPTEL or MIT OpenCourseWare, then paste any
            video link above to watch it inside ExamMind.
          </p>
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Enter a topic you want to learn..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleTopicSearch()}
              className="pl-10 pr-24"
            />
            <Button
              onClick={() => void handleTopicSearch()}
              disabled={searchLoading || !topic.trim()}
              size="sm"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 gap-1.5"
            >
              {searchLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {searchLoading ? 'Searching…' : 'Find videos'}
            </Button>
          </div>
          {searchError && <p className="mb-4 text-sm text-destructive">{searchError}</p>}
          {searchResult && !searchLoading && (
            <div className="space-y-3">
              {searchResult.links.map((link) => (
                <Card key={link.id} className="border-border/60">
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <Badge variant="outline" className="text-[10px]">{link.platform}</Badge>
                      <p className="mt-1.5 text-sm font-semibold leading-snug">{link.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{link.description}</p>
                    </div>
                    <a href={link.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                      <Button variant="outline" size="sm" className="gap-1.5">
                        Open search <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </a>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
