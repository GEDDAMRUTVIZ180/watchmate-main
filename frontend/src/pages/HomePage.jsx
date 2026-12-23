import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import {
  Video,
  ArrowRight,
  Link2,
  PlusCircle,
  Copy,
  Check,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const SIGNALING_SERVER_URL =
  import.meta.env.VITE_SIGNALING_URL ||
  (import.meta.env.PROD
    ? 'https://watchmate-main.onrender.com'
    : 'http://localhost:8080');

export default function HomePage() {
  const navigate = useNavigate();
  const [roomInput, setRoomInput] = useState('');
  const [serverOnline, setServerOnline] = useState(null);
  const [createdRoomId, setCreatedRoomId] = useState('');
  const [copied, setCopied] = useState(false);

  // Check backend signaling server health on load
  useEffect(() => {
    let active = true;
    fetch(`${SIGNALING_SERVER_URL}/health`)
      .then((res) => {
        if (active) setServerOnline(res.ok);
      })
      .catch(() => {
        if (active) setServerOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const createdRoomUrl = createdRoomId
    ? `${window.location.origin}/room/${createdRoomId}`
    : '';

  const handleCreateRoom = () => {
    const id = uuidv4();
    setCreatedRoomId(id);
    setCopied(false);
  };

  const handleCopyLink = async () => {
    if (!createdRoomUrl) return;
    try {
      await navigator.clipboard.writeText(createdRoomUrl);
      setCopied(true);
      toast.success('Room link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link.');
    }
  };

  const handleShareWhatsApp = () => {
    if (!createdRoomUrl) return;
    const text = encodeURIComponent(`Join my WatchMate video room: ${createdRoomUrl}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const handleJoinRoom = (e) => {
    e.preventDefault();
    const trimmed = roomInput.trim();
    if (!trimmed) return;

    // Support pasting either a full URL or just the room ID
    const parts = trimmed.split('/room/');
    const roomId = parts.length > 1 ? parts[1].split(/[?#]/)[0] : trimmed;
    if (roomId) {
      navigate(`/room/${roomId}`);
    }
  };

  return (
    <div className="relative min-h-screen bg-watchmate-split text-slate-900 flex flex-col overflow-hidden">
      {/* Top Navigation Bar */}
      <header className="relative z-10 border-b border-white/15 bg-white/10 backdrop-blur-md">
        <div className="container mx-auto px-6 h-16 flex items-center justify-between max-w-5xl">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
              <Video className="w-4 h-4" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-white">
              WatchMate
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium px-3.5 py-1.5 rounded-full border border-white/25 bg-white/95 shadow-sm">
            <span
              className={`h-2 w-2 rounded-full ${
                serverOnline === true
                  ? 'bg-emerald-500'
                  : serverOnline === false
                    ? 'bg-red-500'
                    : 'bg-blue-500 animate-pulse'
              }`}
            />
            <span className="text-slate-700">
              {serverOnline === true
                ? 'Server Online'
                : serverOnline === false
                  ? 'Server Offline'
                  : 'Checking Server...'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Centered Action Hub */}
      <main className="relative z-10 flex-1 container mx-auto px-6 py-12 flex items-center justify-center max-w-4xl">
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
          {/* Create Room Panel */}
          <div className="bg-white/95 backdrop-blur-md border border-emerald-200 rounded-3xl p-6 shadow-xl flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-100 px-3 py-1 rounded-full">
                <PlusCircle className="w-3.5 h-3.5" />
                <span>New Room</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Create a Room
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Generate a private room link to copy, share on WhatsApp, and start your call.
              </p>
            </div>

            {!createdRoomId ? (
              <div className="pt-2">
                <Button
                  onClick={handleCreateRoom}
                  size="lg"
                  className="w-full rounded-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold gap-2 shadow-md shadow-emerald-700/20 transition-all hover:-translate-y-0.5">
                  <Video className="w-4 h-4" />
                  Create Room
                </Button>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-3.5 py-2">
                  <span className="text-xs text-slate-700 truncate flex-1 font-mono">
                    {createdRoomUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    title="Copy link"
                    className="text-emerald-700 hover:text-emerald-900 p-1">
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    onClick={handleCopyLink}
                    variant="outline"
                    className="rounded-full border-emerald-200 text-emerald-800 hover:bg-emerald-50 gap-1.5 text-xs font-semibold">
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Link'}
                  </Button>

                  <Button
                    type="button"
                    onClick={handleShareWhatsApp}
                    className="rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white gap-1.5 text-xs font-semibold shadow-sm">
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </Button>
                </div>

                <Button
                  type="button"
                  onClick={() => navigate(`/room/${createdRoomId}`)}
                  className="w-full rounded-full bg-emerald-700 hover:bg-emerald-800 text-white font-semibold gap-2 shadow-md">
                  <ExternalLink className="w-4 h-4" />
                  Enter Room Now
                </Button>
              </div>
            )}
          </div>

          {/* Join Existing Room Panel */}
          <div className="bg-white/95 backdrop-blur-md border border-blue-200 rounded-3xl p-6 shadow-xl flex flex-col justify-between gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 bg-blue-100 px-3 py-1 rounded-full">
                <Link2 className="w-3.5 h-3.5" />
                <span>Join Room</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Join Existing Room
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Paste a room ID or link shared by your friend to jump straight into the call.
              </p>
            </div>

            <form onSubmit={handleJoinRoom} className="space-y-3 pt-2">
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="Paste room ID or link..."
                className="w-full h-11 rounded-full border border-blue-200 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
              <Button
                type="submit"
                disabled={!roomInput.trim()}
                size="lg"
                className="w-full rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-md shadow-blue-600/20 transition-all hover:-translate-y-0.5 disabled:opacity-40">
                Join Room
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
