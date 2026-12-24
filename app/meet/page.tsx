'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Circle,
  Copy,
  Loader2,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Send,
  Square,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

interface SignalPayload {
  from: string;
  to: string;
  kind: 'offer' | 'answer' | 'ice';
  data: unknown;
}

interface ChatMessage {
  id: string;
  from: string;
  name: string;
  text: string;
  at: string;
}

interface Participant {
  peerId: string;
  name: string;
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function randomPeerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `peer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const VIDEO_CLASS = 'h-full w-full rounded-xl bg-neutral-900 object-cover shadow-lg';

export default function MeetPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const myName = user?.email?.split('@')[0] ?? 'Learner';

  const [code, setCode] = useState('');
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [breakoutInvite, setBreakoutInvite] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState('');
  const [recording, setRecording] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const peersRef = useRef(new Map<string, RTCPeerConnection>());
  const peerIdRef = useRef<string>(randomPeerId());
  const roomCodeRef = useRef<string>('');
  const remoteVideoRefs = useRef(new Map<string, HTMLVideoElement>());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordRafRef = useRef<number | null>(null);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/signin');
  }, [authLoading, user, router]);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('room');
    if (wanted) setCode(wanted.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [joined]);

  useEffect(() => {
    const node = chatScrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chatMessages]);

  const sendSignal = useCallback((payload: SignalPayload) => {
    void channelRef.current?.send({ type: 'broadcast', event: 'signal', payload });
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    setRemoteStreams((prev) => {
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const createPeer = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peersRef.current.set(peerId, pc);
      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) pc.addTrack(track, stream);
      }
      pc.ontrack = (event) => {
        const [remote] = event.streams;
        if (remote) {
          setRemoteStreams((prev) => ({ ...prev, [peerId]: remote }));
        } else if (event.track) {
          setRemoteStreams((prev) => {
            const current = prev[peerId] ?? new MediaStream();
            if (!current.getTracks().includes(event.track)) current.addTrack(event.track);
            return { ...prev, [peerId]: current };
          });
        }
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({ from: peerIdRef.current, to: peerId, kind: 'ice', data: event.candidate.toJSON() });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') closePeer(peerId);
      };
      return pc;
    },
    [closePeer, sendSignal]
  );

  const handleSignal = useCallback(
    async (payload: SignalPayload) => {
      const me = peerIdRef.current;
      if (!payload || payload.to !== me || payload.from === me) return;
      const pc = createPeer(payload.from);
      try {
        if (payload.kind === 'offer') {
          const polite = me < payload.from;
          if (pc.signalingState === 'have-local-offer') {
            if (!polite) return;
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(payload.data as RTCSessionDescriptionInit);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({ from: me, to: payload.from, kind: 'answer', data: pc.localDescription });
        } else if (payload.kind === 'answer') {
          if (pc.signalingState === 'stable') return;
          await pc.setRemoteDescription(payload.data as RTCSessionDescriptionInit);
        } else if (payload.kind === 'ice') {
          await pc.addIceCandidate(payload.data as RTCIceCandidateInit);
        }
      } catch {
        // Stale signal for a peer that already left.
      }
    },
    [createPeer, sendSignal]
  );

  const stopRecording = useCallback((save: boolean) => {
    if (recordRafRef.current !== null) cancelAnimationFrame(recordRafRef.current);
    recordRafRef.current = null;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive' && save) {
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'video/webm' });
        recordChunksRef.current = [];
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'exammind-meeting.webm';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setNotice('Recording downloaded.');
      };
      recorder.stop();
    } else {
      recordChunksRef.current = [];
    }
    if (recordAudioCtxRef.current) {
      void recordAudioCtxRef.current.close().catch(() => undefined);
      recordAudioCtxRef.current = null;
    }
    setRecording(false);
  }, []);

  const teardownSignaling = useCallback(
    (notifyPeers: boolean) => {
      const channel = channelRef.current;
      if (channel) {
        if (notifyPeers) {
          void channel.send({
            type: 'broadcast',
            event: 'leave',
            payload: { from: peerIdRef.current },
          });
        }
        void supabase.removeChannel(channel);
        channelRef.current = null;
      }
      for (const peerId of Array.from(peersRef.current.keys())) closePeer(peerId);
      setRemoteStreams({});
      setParticipants([]);
    },
    [closePeer]
  );

  const leaveRoom = useCallback(() => {
    stopRecording(false);
    teardownSignaling(true);
    const stream = localStreamRef.current;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    cameraTrackRef.current = null;
    screenTrackRef.current = null;
    setJoined(false);
    setSharing(false);
    setMicOn(true);
    setCamOn(true);
    setChatMessages([]);
    setBreakoutInvite(null);
  }, [stopRecording, teardownSignaling]);

  const joinRoom = useCallback(
    async (rawCode: string) => {
      const roomCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (roomCode.length < 4) {
        setError('Enter a room code of at least 4 characters, or generate one.');
        return;
      }
      setError(null);
      setNotice(null);
      setJoining(true);

      let stream: MediaStream;
      try {
        const gum = navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        const timedOut = new Promise<never>((_resolve, reject) => {
          setTimeout(() => reject(new Error('__gum_timeout__')), 15000);
        });
        stream = await Promise.race([gum, timedOut]);
      } catch (err) {
        setJoining(false);
        const name = err instanceof DOMException ? err.name : '';
        setError(
          err instanceof Error && err.message === '__gum_timeout__'
            ? 'Camera/microphone access did not respond. Allow permission in your browser and try again.'
            : name === 'NotAllowedError' || name === 'SecurityError'
              ? 'Camera/microphone permission was blocked. Allow access for this site and try again.'
              : name === 'NotFoundError'
                ? 'No camera or microphone was found. Connect one and try again.'
                : 'Could not start your camera/microphone. Check your devices and try again.'
        );
        return;
      }

      localStreamRef.current = stream;
      cameraTrackRef.current = stream.getVideoTracks()[0] ?? null;
      roomCodeRef.current = roomCode;
      setCode(roomCode);
      setChatMessages([]);
      setBreakoutInvite(null);

      const channel = supabase.channel(`meet-${roomCode.toLowerCase()}`, {
        config: {
          broadcast: { ack: false },
          presence: { key: peerIdRef.current },
        },
      });
      channelRef.current = channel;

      channel.on('broadcast', { event: 'signal' }, ({ payload }) => {
        void handleSignal(payload as SignalPayload);
      });
      channel.on('broadcast', { event: 'leave' }, ({ payload }) => {
        const from = (payload as { from?: string } | null)?.from;
        if (from && from !== peerIdRef.current) closePeer(from);
      });
      channel.on('broadcast', { event: 'chat' }, ({ payload }) => {
        const msg = payload as ChatMessage;
        if (msg && msg.from !== peerIdRef.current) {
          setChatMessages((prev) => [...prev.slice(-99), msg]);
        }
      });
      channel.on('broadcast', { event: 'breakout' }, ({ payload }) => {
        const p = payload as { room?: string; to?: string } | null;
        if (!p?.room) return;
        if (!p.to || p.to === peerIdRef.current) setBreakoutInvite(p.room);
      });
      channel.on('broadcast', { event: 'join' }, ({ payload }) => {
        const from = (payload as { from?: string } | null)?.from;
        if (!from || from === peerIdRef.current) return;
        const pc = createPeer(from);
        void (async () => {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal({ from: peerIdRef.current, to: from, kind: 'offer', data: pc.localDescription });
          } catch {
            // Peer may have left already.
          }
        })();
      });
      channel.on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ peerId?: string; name?: string }>();
        const list: Participant[] = [];
        for (const key of Object.keys(state)) {
          for (const meta of state[key]) {
            if (meta.peerId) list.push({ peerId: meta.peerId, name: meta.name ?? 'Participant' });
          }
        }
        setParticipants(list);
      });

      const subscribeTimer = setTimeout(() => {
        if (channelRef.current === channel) {
          setJoining(false);
          setError('Could not connect to the meeting room. Check your connection and try again.');
          void supabase.removeChannel(channel);
        }
      }, 15000);

      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(subscribeTimer);
          await channel.track({ peerId: peerIdRef.current, name: myName });
          setJoining(false);
          setJoined(true);
          void channel.send({
            type: 'broadcast',
            event: 'join',
            payload: { from: peerIdRef.current },
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(subscribeTimer);
          setJoining(false);
          setError('Could not connect to the meeting room. Check your connection and try again.');
        }
      });
    },
    [closePeer, createPeer, handleSignal, myName, sendSignal]
  );

  useEffect(() => {
    for (const [peerId, stream] of Object.entries(remoteStreams)) {
      const el = remoteVideoRefs.current.get(peerId);
      if (el && el.srcObject !== stream) el.srcObject = stream;
    }
  }, [remoteStreams, joined]);

  useEffect(() => {
    return () => {
      const channel = channelRef.current;
      if (channel) {
        void channel.send({
          type: 'broadcast',
          event: 'leave',
          payload: { from: peerIdRef.current },
        });
        void supabase.removeChannel(channel);
      }
      for (const pc of Array.from(peersRef.current.values())) pc.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (recordRafRef.current !== null) cancelAnimationFrame(recordRafRef.current);
    };
  }, []);

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micOn;
    stream.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };

  const toggleCamera = () => {
    const track = cameraTrackRef.current;
    if (!track) return;
    const next = !camOn;
    track.enabled = next;
    setCamOn(next);
  };

  const toggleScreenShare = async () => {
    if (sharing) {
      const camera = cameraTrackRef.current;
      const screen = screenTrackRef.current;
      if (camera) {
        for (const pc of Array.from(peersRef.current.values())) {
          const sender = pc.getSenders().find((s: RTCRtpSender) => s.track?.kind === 'video');
          if (sender && camera.readyState === 'live') void sender.replaceTrack(camera);
        }
        camera.enabled = camOn;
      }
      screen?.stop();
      screenTrackRef.current = null;
      setSharing(false);
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      screenTrackRef.current = track;
      for (const pc of Array.from(peersRef.current.values())) {
        const sender = pc.getSenders().find((s: RTCRtpSender) => s.track?.kind === 'video');
        if (sender) void sender.replaceTrack(track);
      }
      track.onended = () => {
        screenTrackRef.current = null;
        setSharing(false);
      };
      setSharing(true);
    } catch {
      setError('Screen sharing was cancelled or blocked by the browser.');
    }
  };

  const sendChat = () => {
    const text = chatDraft.trim();
    const channel = channelRef.current;
    if (!text || !channel) return;
    const msg: ChatMessage = {
      id: `${peerIdRef.current}-${Date.now()}`,
      from: peerIdRef.current,
      name: myName,
      text: text.slice(0, 1000),
      at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev.slice(-99), msg]);
    void channel.send({ type: 'broadcast', event: 'chat', payload: msg });
    setChatDraft('');
  };

  const startBreakout = (suffix: string, to?: string) => {
    const room = `${roomCodeRef.current}${suffix}`;
    void channelRef.current?.send({
      type: 'broadcast',
      event: 'breakout',
      payload: { room, to: to ?? '' },
    });
    setNotice(to ? `Breakout ${room} invite sent.` : `Breakout room ${room} announced to everyone.`);
  };

  const joinBreakout = async (room: string) => {
    const mainCode = roomCodeRef.current.replace(/[A-Z]$/, '');
    leaveRoom();
    setBreakoutInvite(null);
    await joinRoom(room);
    setNotice(`You are in breakout room ${room}. Use Leave, then rejoin ${mainCode} to come back.`);
  };

  const startRecording = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const draw = () => {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, 960, 540);
      const videos: HTMLVideoElement[] = [];
      if (localVideoRef.current) videos.push(localVideoRef.current);
      for (const el of Array.from(remoteVideoRefs.current.values())) videos.push(el);
      const cols = videos.length <= 1 ? 1 : 2;
      const rows = Math.ceil(videos.length / cols) || 1;
      const w = 960 / cols;
      const h = 540 / rows;
      videos.forEach((vid, i) => {
        const x = (i % cols) * w;
        const y = Math.floor(i / cols) * h;
        try {
          ctx.drawImage(vid, x, y, w, h);
        } catch {
          // Video not ready yet; skip this frame.
        }
      });
      recordRafRef.current = requestAnimationFrame(draw);
    };
    draw();

    // Mix local + remote audio into one track.
    let combined = new MediaStream(canvas.captureStream(30).getVideoTracks());
    try {
      const audioCtx = new AudioContext();
      recordAudioCtxRef.current = audioCtx;
      const dest = audioCtx.createMediaStreamDestination();
      const sources: MediaStream[] = [];
      if (localStreamRef.current) sources.push(localStreamRef.current);
      for (const s of Object.values(remoteStreams)) sources.push(s);
      for (const s of sources) {
        for (const track of s.getAudioTracks()) {
          try {
            audioCtx.createMediaStreamSource(new MediaStream([track])).connect(dest);
          } catch {
            // Track unavailable; continue with others.
          }
        }
      }
      combined = new MediaStream([
        ...canvas.captureStream(30).getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);
    } catch {
      // Video-only recording fallback.
    }

    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find(
      (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)
    );
    if (typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser.');
      return;
    }
    recordChunksRef.current = [];
    const recorder = new MediaRecorder(combined, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordChunksRef.current.push(e.data);
    };
    recorderRef.current = recorder;
    recorder.start(500);
    setRecording(true);
    setNotice('Recording started locally in your browser. Stop to download the file.');
  };

  const copyInvite = async () => {
    const link = `${window.location.origin}/meet?room=${roomCodeRef.current}`;
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Invite link copied — share it with anyone signed in to ExamMind.');
    } catch {
      setNotice(link);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const remoteIds = Object.keys(remoteStreams);
  const others = participants.filter((p) => p.peerId !== peerIdRef.current);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">Meet</h1>
            <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
              <Video className="h-3 w-3" />
              Your own video rooms
            </Badge>
          </div>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            ExamMind built-in meeting room: share a room code or invite link, and talk face-to-face
            with camera, microphone, screen sharing, in-call chat, local recording and breakout rooms.
            Media flows directly between browsers (WebRTC mesh) — nothing is recorded or sent to ExamMind servers.
          </p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
            {notice}
          </div>
        )}
        {breakoutInvite && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
            <span>
              You were invited to breakout room <span className="font-mono font-semibold">{breakoutInvite}</span>.
            </span>
            <Button size="sm" onClick={() => void joinBreakout(breakoutInvite)}>Join breakout</Button>
            <Button size="sm" variant="outline" onClick={() => setBreakoutInvite(null)}>Stay here</Button>
          </div>
        )}

        {!joined ? (
          <Card className="mx-auto max-w-xl">
            <CardContent className="space-y-4 p-6">
              <div className="space-y-2">
                <Label htmlFor="room-code">Room code</Label>
                <div className="flex gap-2">
                  <Input
                    id="room-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                    placeholder="e.g. STUDY42"
                    className="font-mono uppercase"
                    onKeyDown={(e) => e.key === 'Enter' && void joinRoom(code)}
                  />
                  <Button type="button" variant="outline" onClick={() => setCode(randomCode())}>
                    Generate
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Anyone signed in who enters this code joins the same room. Small groups (2–4) work best;
                  mesh calling degrades beyond ~6 people.
                </p>
              </div>
              <Button className="w-full gap-2" disabled={joining} onClick={() => void joinRoom(code)}>
                {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                {joining ? 'Connecting…' : 'Join room'}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Your browser will ask for camera and microphone permission.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                Room {roomCodeRef.current}
              </Badge>
              <Badge variant="secondary" className="gap-1 text-xs">
                <Users className="h-3 w-3" />
                {participants.length > 0 ? participants.length : remoteIds.length + 1} in room
              </Badge>
              {recording && (
                <Badge variant="destructive" className="gap-1 text-xs">
                  <Circle className="h-2.5 w-2.5 fill-current" /> Recording locally
                </Badge>
              )}
              <Button variant="outline" size="sm" className="ml-auto gap-1.5" onClick={() => void copyInvite()}>
                <Copy className="h-3.5 w-3.5" /> Copy invite link
              </Button>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
              <div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="relative">
                    <video ref={localVideoRef} autoPlay playsInline muted className={VIDEO_CLASS} />
                    <Badge className="absolute bottom-2 left-2 text-[10px]">You{sharing ? ' (sharing screen for others)' : ''}</Badge>
                    {!camOn && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-neutral-900/80 text-sm text-neutral-300">
                        Camera off
                      </div>
                    )}
                  </div>
                  {remoteIds.map((peerId) => (
                    <div key={peerId} className="relative">
                      <video
                        ref={(el) => {
                          if (el) remoteVideoRefs.current.set(peerId, el);
                          else remoteVideoRefs.current.delete(peerId);
                        }}
                        autoPlay
                        playsInline
                        className={VIDEO_CLASS}
                      />
                      <Badge variant="secondary" className="absolute bottom-2 left-2 text-[10px]">
                        {participants.find((p) => p.peerId === peerId)?.name ?? 'Participant'}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <Button variant={micOn ? 'outline' : 'destructive'} size="lg" className="gap-2 rounded-full" onClick={toggleMic}>
                    {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    {micOn ? 'Mute' : 'Unmute'}
                  </Button>
                  <Button variant={camOn ? 'outline' : 'destructive'} size="lg" className="gap-2 rounded-full" onClick={toggleCamera}>
                    {camOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                    {camOn ? 'Camera off' : 'Camera on'}
                  </Button>
                  <Button variant={sharing ? 'default' : 'outline'} size="lg" className="gap-2 rounded-full" onClick={() => void toggleScreenShare()}>
                    <MonitorUp className="h-4 w-4" />
                    {sharing ? 'Stop sharing' : 'Share screen'}
                  </Button>
                  {recording ? (
                    <Button variant="outline" size="lg" className="gap-2 rounded-full border-destructive/50 text-destructive hover:bg-destructive/10" onClick={() => stopRecording(true)}>
                      <Square className="h-4 w-4 fill-current" /> Stop &amp; save
                    </Button>
                  ) : (
                    <Button variant="outline" size="lg" className="gap-2 rounded-full" onClick={startRecording}>
                      <Circle className="h-4 w-4 fill-destructive text-destructive" /> Record
                    </Button>
                  )}
                  <Button variant="destructive" size="lg" className="gap-2 rounded-full" onClick={leaveRoom}>
                    <PhoneOff className="h-4 w-4" />
                    Leave
                  </Button>
                </div>

                {/* Breakout controls */}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Breakouts</span>
                  <Button variant="outline" size="sm" onClick={() => startBreakout('A')}>
                    Announce room A to everyone
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startBreakout('B')}>
                    Announce room B to everyone
                  </Button>
                  <select
                    aria-label="Participant to assign"
                    value={assignTarget}
                    onChange={(e) => setAssignTarget(e.target.value)}
                    className="rounded-md border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="">Select participant…</option>
                    {others.map((p) => (
                      <option key={p.peerId} value={p.peerId}>{p.name}</option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!assignTarget}
                    onClick={() => assignTarget && startBreakout('A', assignTarget)}
                  >
                    Assign to A
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!assignTarget}
                    onClick={() => assignTarget && startBreakout('B', assignTarget)}
                  >
                    Assign to B
                  </Button>
                </div>
              </div>

              {/* In-call chat */}
              <Card className="flex min-h-[320px] flex-col">
                <CardContent className="flex min-h-0 flex-1 flex-col p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    In-call chat
                  </p>
                  <div ref={chatScrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                    {chatMessages.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        No messages yet. Say hello to the room.
                      </p>
                    ) : (
                      chatMessages.map((msg) => (
                        <div key={msg.id} className={cn(msg.from === peerIdRef.current && 'text-right')}>
                          <p className="text-[11px] font-medium text-muted-foreground">{msg.name}</p>
                          <p
                            className={cn(
                              'inline-block max-w-[90%] rounded-lg px-2.5 py-1.5 text-left text-sm',
                              msg.from === peerIdRef.current
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted'
                            )}
                          >
                            {msg.text}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <Input
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                      placeholder="Message the room…"
                      maxLength={1000}
                    />
                    <Button size="icon" onClick={sendChat} disabled={!chatDraft.trim()} aria-label="Send chat message">
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            <p className="mt-3 text-center text-xs text-muted-foreground">
              Media connects directly between participants (WebRTC mesh). Recording is made locally in
              your browser and downloads to your device when you stop it — tell everyone before recording.
            </p>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
