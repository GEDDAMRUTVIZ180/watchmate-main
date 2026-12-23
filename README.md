# WatchMate — Peer-to-Peer Video Chat & Screen Sharing

WatchMate is a real-time 1-on-1 video conferencing, screen-sharing, and in-call chat application built in **JavaScript** with **React + Vite**, **WebRTC**, **Socket.IO**, and **Express**.

## Key Features

- **1-on-1 Private Rooms**: Create a room with a unique UUID or join via room link/ID (enforces a 2-peer room limit).
- **WebRTC Perfect Negotiation**: Handles SDP offer/answer collisions cleanly so both peers can connect and renegotiate tracks (such as screen sharing) without dropping the call.
- **Screen Sharing (Start & Stop)**: Share your screen + audio with live toggle and automatic cleanup when stopped from the UI or browser bar.
- **In-Call Real-Time Chat**: Collapsible room chat panel with timestamps and unread message badges.
- **Live Connection & Call Status**: Real-time signaling server health indicator, WebRTC connection state badge, and call duration timer (`MM:SS`).
- **STUN/TURN NAT Traversal**: Configured with STUN and TURN servers for reliable peer-to-peer connections across networks.

## Architecture

```text
+-------------------+         Socket.IO Signaling          +-------------------+
|  Frontend (React) | <----------------------------------> |  Backend (Node)   |
|  Vite + Tailwind  |   room-join, ready, message (SDP/ICE) | Express + Socket.IO|
+-------------------+                                      +-------------------+
          ^                                                          ^
          |                  WebRTC Peer-to-Peer                     |
          +------------ Audio / Video / Screen Streams --------------+
```

## Project Structure

```text
watchmate-main/
├── .gitignore
├── README.md
├── backend/                       # Node.js + Express + Socket.IO signaling server
│   ├── .env.example
│   ├── package.json
│   └── src/index.js               # Room management, health check & signaling relay
└── frontend/                      # React + Vite + React Router + Tailwind CSS
    ├── .env.example
    ├── index.html
    ├── vite.config.js
    ├── tailwind.config.js
    ├── jsconfig.json
    ├── package.json
    └── src/
        ├── main.jsx               # Entry point, BrowserRouter & Toaster
        ├── App.jsx                # Routes (/ and /room/:id)
        ├── index.css              # Tailwind & theme variables
        ├── pages/
        │   ├── HomePage.jsx       # Landing dashboard (Create/Join Room + Server Status)
        │   └── RoomPage.jsx       # Call dashboard (Video, Screen Share, Chat, Controls)
        ├── components/
        │   ├── Home/CreateRoom.jsx
        │   └── ui/                # button.jsx, sonner.jsx
        └── lib/utils.js
```

## Getting Started

### 1. Start the Backend (Signaling Server)

```bash
cd backend
npm install
npm run dev
```

Runs on `http://localhost:8080` (configurable via `.env`, see `backend/.env.example`).

### 2. Start the Frontend (React + Vite)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:3000` (configurable via `VITE_SIGNALING_URL`, see `frontend/.env.example`).
