import { useEffect, useRef, useCallback, useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Button } from '@/components/ui/button';
import {
  Mic,
  MicOff,
  Camera,
  CameraOff,
  ScreenShare,
  ScreenShareOff,
  Copy,
  Check,
  PhoneOff,
  Video,
  Monitor,
  User,
  MessageSquare,
  Send,
  X,
  Clock,
  MessageCircle,
  Maximize2,
  Smile,
} from 'lucide-react';
import { SIGNALING_SERVER_URL } from '@/lib/config';
import { toast } from 'sonner';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '👏', '🔥'];

/**
 * Format elapsed seconds into MM:SS for the call duration timer.
 */
function formatDuration(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

/**
 * Show a user-friendly toast notification when camera/mic access fails.
 */
function handleGetUserMediaError(error) {
  switch (error.name) {
    case 'NotAllowedError':
      toast.error('Permission denied: Please allow access to camera/microphone.');
      break;
    case 'NotFoundError':
      toast.error('No camera/microphone found on this device.');
      break;
    case 'NotReadableError':
      toast.error(
        'Could not access your media devices. They may be in use by another application.'
      );
      break;
    case 'OverconstrainedError':
      toast.error('Constraints cannot be satisfied by available devices.');
      break;
    case 'AbortError':
      toast.error('Media capture was aborted.');
      break;
    default:
      toast.error('An unknown error occurred while trying to access media devices.');
  }
}

export default function RoomPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Video & container refs
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const screenStageRef = useRef(null);
  const chatEndRef = useRef(null);

  // Local MediaStream and stream-ID -> content type ('webcam' | 'screen') map
  const localStreamRef = useRef(null);
  const localStreamPromiseRef = useRef(null);
  const screenStreamRef = useRef(null);
  const screenSendersRef = useRef([]);
  const id2ContentRef = useRef(new Map());

  // WebRTC & Socket.IO refs
  const pcRef = useRef(null);
  const socketRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const remoteStreamsRef = useRef(new Map());

  // Perfect Negotiation state refs
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const politeRef = useRef(false);

  // Media & call status state
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [friendMic, setFriendMic] = useState(true);
  const [friendCamera, setFriendCamera] = useState(true);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [hasRemoteScreen, setHasRemoteScreen] = useState(false);
  const [friendConnected, setFriendConnected] = useState(false);
  const [connectionState, setConnectionState] = useState('waiting');
  const [callSeconds, setCallSeconds] = useState(0);
  const [copied, setCopied] = useState(false);

  // Floating emoji reactions & picker state
  const [showReactions, setShowReactions] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState([]);

  // In-call chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  // ICE (STUN + TURN) configuration for NAT traversal across different networks
  const config = useMemo(() => {
    const iceServers = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
          'stun:stun2.l.google.com:19302',
          'stun:stun.cloudflare.com:3478',
          'stun:openrelay.metered.ca:80',
        ],
      },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ];

    if (import.meta.env.VITE_TURN_URL) {
      iceServers.push({
        urls: import.meta.env.VITE_TURN_URL,
        username: import.meta.env.VITE_TURN_USERNAME || '',
        credential: import.meta.env.VITE_TURN_CREDENTIAL || '',
      });
    }

    return { iceServers, iceCandidatePoolSize: 10 };
  }, []);

  // Increment call timer while connected with a friend
  useEffect(() => {
    if (!friendConnected) {
      setCallSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [friendConnected]);

  // Auto-scroll chat to newest message
  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setUnreadCount(0);
    }
  }, [messages, chatOpen]);

  // Show a floating reaction badge for 2.5 seconds
  const spawnReaction = useCallback((emoji, from) => {
    const key = `${Date.now()}-${Math.random()}`;
    setFloatingReactions((prev) => [...prev, { id: key, emoji, from }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== key));
    }, 2500);
  }, []);

  // Renegotiate automatically (e.g., when screen share tracks are added) after initial connection
  const handleNegotiationNeeded = useCallback(async () => {
    if (!pcRef.current?.currentRemoteDescription) return;
    try {
      makingOfferRef.current = true;
      const offer = await pcRef.current.createOffer();
      await pcRef.current.setLocalDescription(offer);

      socketRef.current?.emit(
        'message',
        { description: pcRef.current.localDescription },
        id
      );
    } catch (err) {
      console.error('Negotiation error:', err);
    } finally {
      makingOfferRef.current = false;
    }
  }, [id]);

  // Route a remote stream to either the Friend webcam or Screen Share player
  const attachRemoteStream = useCallback((stream) => {
    const content = id2ContentRef.current.get(stream.id);

    if (content === 'screen') {
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        screenVideoRef.current.play().catch(() => {
          if (screenVideoRef.current) {
            screenVideoRef.current.muted = true;
            screenVideoRef.current.play().catch(() => {});
          }
        });
      }
      setHasRemoteScreen(true);
    } else {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = stream;
        remoteVideoRef.current.play().catch(() => {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.muted = true;
            remoteVideoRef.current.play().catch(() => {});
            toast.info('Tap the video or unmute to hear your friend.');
          }
        });
      }
      setFriendConnected(true);
    }
  }, []);

  // Store incoming remote stream and attach it to the right video element
  const handleTrack = useCallback(
    ({ streams: [stream] }) => {
      if (!stream) return;
      remoteStreamsRef.current.set(stream.id, stream);
      attachRemoteStream(stream);
    },
    [attachRemoteStream]
  );

  // Forward discovered ICE candidates to the remote peer via the signaling server
  const handleICECandidate = useCallback(
    (event) => {
      if (event.candidate) {
        socketRef.current?.emit('message', { candidate: event.candidate }, id);
      }
    },
    [id]
  );

  // Initialize a new RTCPeerConnection with signaling and state handlers
  const createPeer = useCallback(() => {
    const pc = new RTCPeerConnection(config);

    pc.onnegotiationneeded = handleNegotiationNeeded;
    pc.ontrack = handleTrack;
    pc.onicecandidate = handleICECandidate;
    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
      if (pc.connectionState === 'connected') {
        setFriendConnected(true);
      } else if (pc.connectionState === 'failed') {
        pc.restartIce();
      }
    };

    return pc;
  }, [config, handleNegotiationNeeded, handleTrack, handleICECandidate]);

  // Request webcam and microphone access and attach to the local preview
  const getUserMedia = useCallback(async () => {
    if (localStreamRef.current) {
      return localStreamRef.current;
    }
    if (localStreamPromiseRef.current) {
      return localStreamPromiseRef.current;
    }

    localStreamPromiseRef.current = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        id2ContentRef.current.set(stream.id, 'webcam');
        localStreamRef.current = stream;

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        return stream;
      } catch (error) {
        handleGetUserMediaError(error);
        return null;
      } finally {
        localStreamPromiseRef.current = null;
      }
    })();

    return localStreamPromiseRef.current;
  }, []);

  // Handle incoming SDP descriptions and ICE candidates using Perfect Negotiation
  const handlePeerMessage = useCallback(
    async ({ description, candidate }) => {
      try {
        if (description) {
          const offerCollision =
            description.type === 'offer' &&
            (makingOfferRef.current || pcRef.current?.signalingState !== 'stable');

          ignoreOfferRef.current = !politeRef.current && offerCollision;
          if (ignoreOfferRef.current) {
            return;
          }

          await pcRef.current?.setRemoteDescription(description);

          // Flush any ICE candidates that arrived before remoteDescription was set
          if (pendingCandidatesRef.current.length > 0 && pcRef.current) {
            for (const queued of pendingCandidatesRef.current) {
              try {
                await pcRef.current.addIceCandidate(queued);
              } catch {
                // Ignore stale candidates
              }
            }
            pendingCandidatesRef.current = [];
          }

          if (description.type === 'offer') {
            const answer = await pcRef.current?.createAnswer();
            await pcRef.current?.setLocalDescription(answer);
            socketRef.current?.emit(
              'message',
              { description: pcRef.current?.localDescription },
              id
            );
          }
        } else if (candidate) {
          if (!pcRef.current?.remoteDescription) {
            pendingCandidatesRef.current.push(candidate);
            return;
          }
          try {
            await pcRef.current?.addIceCandidate(candidate);
          } catch (err) {
            if (!ignoreOfferRef.current) {
              throw err;
            }
          }
        }
      } catch (err) {
        console.error('Peer message error:', err);
      }
    },
    [id]
  );

  // Add local tracks, or fallback to recvonly transceivers if camera/mic is unavailable
  const addTracksToPC = useCallback((pc) => {
    const tracks = localStreamRef.current?.getTracks() || [];
    if (tracks.length > 0) {
      tracks.forEach((track) => pc.addTrack(track, localStreamRef.current));
    } else {
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
  }, []);

  // Connect to the Socket.IO signaling server and manage room lifecycle
  useEffect(() => {
    getUserMedia();

    setConnectionState('waking');
    const socket = io(SIGNALING_SERVER_URL);
    socket.on('connect', () => {
      socket.emit('room-join', id);
    });

    // First participant creates the room and waits for a friend
    socket.on('room-created', async () => {
      politeRef.current = false;
      setConnectionState('waiting');
      await getUserMedia();
    });

    // Second participant joins as the polite peer and waits for the creator's offer
    socket.on('room-joined', async () => {
      politeRef.current = true;
      setConnectionState('connecting');
      toast.info('Joined room! Connecting to friend...');

      const pc = createPeer();
      pcRef.current = pc;

      await getUserMedia();
      addTracksToPC(pc);

      socket.emit('id2Content', Array.from(id2ContentRef.current), id);
      socket.emit('ready', id);
    });

    // Room already has 2 participants
    socket.on('room-full', () => {
      toast.error('Room is full.');
      navigate('/');
    });

    // First participant receives 'ready' and explicitly sends the initial WebRTC offer
    socket.on('ready', async () => {
      politeRef.current = false;
      setConnectionState('connecting');
      toast.info('Friend joined! Connecting video...');

      const pc = createPeer();
      pcRef.current = pc;

      await getUserMedia();
      addTracksToPC(pc);

      socket.emit('id2Content', Array.from(id2ContentRef.current), id);

      try {
        makingOfferRef.current = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('message', { description: pc.localDescription }, id);
      } catch (err) {
        console.error('Initial offer error:', err);
      } finally {
        makingOfferRef.current = false;
      }
    });

    // Sync stream ID -> content type ('webcam' | 'screen') from the remote peer
    socket.on('id2Content', (data) => {
      const map = new Map(data);
      map.forEach((value, key) => {
        id2ContentRef.current.set(key, value);
        const existingStream = remoteStreamsRef.current.get(key);
        if (existingStream) {
          attachRemoteStream(existingStream);
        }
      });
    });

    socket.on('message', handlePeerMessage);

    // Clear the screen share stage when the remote peer stops sharing
    socket.on('screen-share-stopped', () => {
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = null;
      }
      setHasRemoteScreen(false);
    });

    // Receive remote mic/camera mute status
    socket.on('media-state', (state) => {
      if (typeof state.mic === 'boolean') setFriendMic(state.mic);
      if (typeof state.camera === 'boolean') setFriendCamera(state.camera);
    });

    // Receive emoji reactions
    socket.on('reaction', (emoji) => {
      spawnReaction(emoji, 'Friend');
    });

    // Receive in-call chat messages from the remote peer
    socket.on('chat-message', (payload) => {
      setMessages((prev) => [...prev, { ...payload, sender: 'friend' }]);
      if (!chatOpenRef.current) {
        setUnreadCount((prev) => prev + 1);
      }
    });

    // Clean up remote video and peer connection when the friend leaves
    socket.on('user-disconnected', () => {
      politeRef.current = false;
      setFriendConnected(false);
      setFriendMic(true);
      setFriendCamera(true);
      setHasRemoteScreen(false);
      setConnectionState('waiting');
      pendingCandidatesRef.current = [];
      remoteStreamsRef.current.clear();

      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = null;
      }
      if (screenVideoRef.current && !isSharingScreen) {
        screenVideoRef.current.srcObject = null;
      }

      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }

      toast.info('Your friend left the room.');
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      socketRef.current = null;
      pcRef.current = null;
    };
  }, [
    id,
    navigate,
    createPeer,
    getUserMedia,
    handlePeerMessage,
    addTracksToPC,
    attachRemoteStream,
    spawnReaction,
  ]);

  const toggleMediaStream = useCallback((type, currentState) => {
    localStreamRef.current?.getTracks().forEach((track) => {
      if (track.kind === type) {
        track.enabled = !currentState;
      }
    });
  }, []);

  const toggleMic = useCallback(async () => {
    if (!localStreamRef.current) {
      await getUserMedia();
      return;
    }
    const nextMic = !mic;
    toggleMediaStream('audio', mic);
    setMic(nextMic);
    socketRef.current?.emit('media-state', { mic: nextMic }, id);
  }, [toggleMediaStream, mic, getUserMedia, id]);

  const toggleCam = useCallback(async () => {
    if (!localStreamRef.current) {
      await getUserMedia();
      return;
    }
    const nextCam = !camera;
    toggleMediaStream('video', camera);
    setCamera(nextCam);
    socketRef.current?.emit('media-state', { camera: nextCam }, id);
  }, [toggleMediaStream, camera, getUserMedia, id]);

  // Stop screen sharing and notify the remote peer
  const stopScreenShare = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current = null;

    screenSendersRef.current.forEach((sender) => {
      try {
        pcRef.current?.removeTrack(sender);
      } catch {
        // Ignore if peer connection is already closed
      }
    });
    screenSendersRef.current = [];

    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }

    setIsSharingScreen(false);
    socketRef.current?.emit('screen-share-stopped', id);
  }, [id]);

  // Start or stop screen sharing
  const handleScreenShare = useCallback(async () => {
    if (isSharingScreen) {
      stopScreenShare();
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ audio: true });
    } catch (error) {
      switch (error.name) {
        case 'NotAllowedError':
          toast.error('Permission denied: Please allow access to screen sharing.');
          break;
        case 'NotFoundError':
          toast.error('No screen found on this device.');
          break;
        default:
          toast.error('Could not start screen sharing.');
      }
      return;
    }

    screenStreamRef.current = stream;
    id2ContentRef.current.set(stream.id, 'screen');
    socketRef.current?.emit('id2Content', Array.from(id2ContentRef.current), id);

    const senders = [];
    stream.getTracks().forEach((track) => {
      if (pcRef.current) {
        senders.push(pcRef.current.addTrack(track, stream));
      }
    });
    screenSendersRef.current = senders;

    const [videoTrack] = stream.getVideoTracks();
    if (videoTrack) {
      videoTrack.onended = () => {
        stopScreenShare();
      };
    }

    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = stream;
      screenVideoRef.current.muted = true;
    }
    setIsSharingScreen(true);
  }, [id, isSharingScreen, stopScreenShare]);

  const handleToggleFullscreen = useCallback(() => {
    if (!screenStageRef.current) return;
    if (!document.fullscreenElement) {
      screenStageRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const handleSendReaction = useCallback(
    (emoji) => {
      spawnReaction(emoji, 'You');
      socketRef.current?.emit('reaction', emoji, id);
      setShowReactions(false);
    },
    [id, spawnReaction]
  );

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success('Room link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link.');
    }
  }, []);

  const handleShareWhatsApp = useCallback(() => {
    const text = encodeURIComponent(`Join my WatchMate video room: ${window.location.href}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }, []);

  const handleSendMessage = useCallback(
    (e) => {
      e.preventDefault();
      const text = chatInput.trim();
      if (!text) return;

      const payload = {
        id: Date.now().toString(),
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, { ...payload, sender: 'you' }]);
      socketRef.current?.emit('chat-message', payload, id);
      setChatInput('');
    },
    [chatInput, id]
  );

  const handleLeaveCall = useCallback(() => {
    navigate('/');
  }, [navigate]);

  const screenActive = isSharingScreen || hasRemoteScreen;

  return (
    <div className="min-h-screen bg-watchmate-split text-slate-900 flex flex-col">
      {/* Room Top Bar */}
      <header className="border-b border-white/15 bg-white/10 backdrop-blur">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-display font-bold text-lg text-white">
            <div className="h-8 w-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
              <Video className="w-4 h-4" />
            </div>
            <span>WatchMate</span>
          </Link>

          <div className="flex items-center gap-2.5">
            {friendConnected && (
              <div className="hidden md:flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-full border border-emerald-200 bg-white text-slate-700 shadow-sm">
                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                <span>{formatDuration(callSeconds)}</span>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2 text-xs px-3 py-1.5 rounded-full border border-emerald-200 bg-white shadow-sm">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionState === 'connected' || friendConnected
                    ? 'bg-emerald-500'
                    : connectionState === 'failed'
                      ? 'bg-red-500'
                      : 'bg-blue-500 animate-pulse'
                }`}
              />
              <span className="text-slate-700 capitalize">
                {friendConnected
                  ? 'Connected'
                  : connectionState === 'connecting'
                    ? 'Connecting...'
                    : connectionState === 'waking'
                      ? 'Connecting to server...'
                      : 'Waiting for friend...'}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyLink}
              className="rounded-full border-blue-200 bg-white hover:bg-blue-50 text-blue-700 gap-1.5">
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy Room Link'}</span>
            </Button>

            <Button
              size="sm"
              onClick={handleShareWhatsApp}
              className="rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white gap-1.5 shadow-sm">
              <MessageCircle className="w-4 h-4" />
              <span className="hidden sm:inline">WhatsApp</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Video + Optional Chat Dashboard */}
      <main className="flex-1 container mx-auto px-4 py-6 flex flex-col justify-between gap-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          {/* Side Panel - Local & Remote Videos */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            {/* Local Video */}
            <div className="relative rounded-xl overflow-hidden border border-border bg-muted shadow-lg aspect-video">
              <div className="absolute top-2.5 left-2.5 z-10 bg-black/60 backdrop-blur-sm text-white px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5">
                <span>You</span>
                {!mic && <MicOff className="w-3 h-3 text-red-400" />}
                {!camera && <CameraOff className="w-3 h-3 text-red-400" />}
              </div>
              <video
                autoPlay
                playsInline
                ref={localVideoRef}
                muted
                className="w-full h-full object-cover"
              />
            </div>

            {/* Remote Video */}
            <div className="relative rounded-xl overflow-hidden border border-border bg-muted shadow-lg aspect-video">
              <div className="absolute top-2.5 left-2.5 z-10 bg-black/60 backdrop-blur-sm text-white px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5">
                <span>Friend</span>
                {friendConnected && !friendMic && <MicOff className="w-3 h-3 text-red-400" />}
                {friendConnected && !friendCamera && <CameraOff className="w-3 h-3 text-red-400" />}
              </div>
              {!friendConnected && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-2 p-4 text-center">
                  <User className="w-8 h-8 opacity-40" />
                  <span className="text-xs">Waiting for friend to join...</span>
                </div>
              )}
              <video
                autoPlay
                playsInline
                ref={remoteVideoRef}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {/* Main Screen Share Stage */}
          <div className={chatOpen ? 'lg:col-span-6' : 'lg:col-span-9'}>
            <div
              ref={screenStageRef}
              className="relative h-full min-h-[380px] lg:min-h-[520px] bg-white/75 backdrop-blur rounded-2xl border border-white/50 shadow-lg overflow-hidden flex items-center justify-center">
              {/* Floating Emoji Reactions Overlay */}
              {floatingReactions.length > 0 && (
                <div className="absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2 pointer-events-none">
                  {floatingReactions.map((r) => (
                    <div
                      key={r.id}
                      className="px-3 py-1.5 rounded-full bg-white/95 border border-emerald-200 shadow-md text-sm font-medium animate-bounce">
                      <span className="mr-1.5 text-base">{r.emoji}</span>
                      <span className="text-xs text-slate-600">{r.from}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Fullscreen button when screen is active */}
              {screenActive && (
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  title="Toggle Fullscreen"
                  className="absolute top-3 right-3 z-20 h-9 w-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors">
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}

              {!screenActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 gap-3 p-6 text-center pointer-events-none">
                  <div className="h-14 w-14 rounded-2xl bg-white border border-emerald-200 flex items-center justify-center shadow-sm">
                    <Monitor className="w-7 h-7 text-emerald-700 opacity-75" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      No screen is being shared
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      Click the Screen Share button below to share your screen with your friend.
                    </p>
                  </div>
                </div>
              )}
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          {/* Collapsible In-Call Chat Panel */}
          {chatOpen && (
            <aside className="lg:col-span-3 bg-white/95 border border-emerald-200 rounded-2xl shadow-lg flex flex-col h-[420px] lg:h-[520px]">
              <div className="px-4 py-3 border-b border-emerald-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <MessageSquare className="w-4 h-4 text-emerald-700" />
                  <span>Room Chat</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center mt-8">
                    No messages yet. Say hello!
                  </p>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.sender === 'you' ? 'items-end' : 'items-start'
                      }`}>
                      <span className="text-[10px] text-slate-500 mb-1">
                        {msg.sender === 'you' ? 'You' : 'Friend'} • {msg.time}
                      </span>
                      <div
                        className={`px-3 py-2 rounded-2xl text-xs max-w-[85%] break-words ${
                          msg.sender === 'you'
                            ? 'bg-emerald-700 text-white font-medium'
                            : 'bg-slate-100 text-slate-900'
                        }`}>
                        {msg.text}
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-emerald-100 flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 h-9 rounded-full border border-emerald-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-9 w-9 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white"
                  disabled={!chatInput.trim()}>
                  <Send className="w-4 h-4" />
                </Button>
              </form>
            </aside>
          )}
        </div>

        {/* Floating Control Dock */}
        <div className="relative flex justify-center pb-2">
          {/* Emoji Reaction Picker Popover */}
          {showReactions && (
            <div className="absolute -top-14 bg-white border border-emerald-200 rounded-full shadow-xl px-3 py-1.5 flex items-center gap-2 z-30">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSendReaction(emoji)}
                  className="text-xl hover:scale-125 transition-transform px-1">
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="bg-white/95 backdrop-blur rounded-full shadow-xl border border-emerald-200 px-5 py-3">
            <div className="flex items-center gap-3">
              <Button
                size="lg"
                onClick={toggleMic}
                title={mic ? 'Mute Microphone' : 'Unmute Microphone'}
                className={`rounded-full h-12 w-12 p-0 transition-all hover:scale-105 ${
                  mic
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}>
                {mic ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </Button>

              <Button
                size="lg"
                onClick={toggleCam}
                title={camera ? 'Turn Off Camera' : 'Turn On Camera'}
                className={`rounded-full h-12 w-12 p-0 transition-all hover:scale-105 ${
                  camera
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}>
                {camera ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5" />}
              </Button>

              <Button
                size="lg"
                onClick={handleScreenShare}
                title={isSharingScreen ? 'Stop Screen Share' : 'Share Screen'}
                className={`rounded-full h-12 w-12 p-0 transition-all hover:scale-105 ${
                  isSharingScreen
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
                }`}>
                {isSharingScreen ? (
                  <ScreenShareOff className="w-5 h-5" />
                ) : (
                  <ScreenShare className="w-5 h-5" />
                )}
              </Button>

              <Button
                size="lg"
                onClick={() => setShowReactions((prev) => !prev)}
                title="Send Reaction"
                className={`rounded-full h-12 w-12 p-0 transition-all hover:scale-105 ${
                  showReactions
                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200'
                }`}>
                <Smile className="w-5 h-5" />
              </Button>

              <Button
                size="lg"
                onClick={() => setChatOpen((prev) => !prev)}
                title="Toggle Chat"
                className={`relative rounded-full h-12 w-12 p-0 transition-all hover:scale-105 ${
                  chatOpen
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                }`}>
                <MessageSquare className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </Button>

              <div className="h-6 w-px bg-emerald-200 mx-1" />

              <Button
                size="lg"
                onClick={handleLeaveCall}
                title="Leave Call"
                className="rounded-full h-12 px-5 gap-2 bg-red-600 hover:bg-red-700 text-white transition-all hover:scale-105">
                <PhoneOff className="w-4 h-4" />
                <span className="hidden sm:inline text-sm font-medium">Leave</span>
              </Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
