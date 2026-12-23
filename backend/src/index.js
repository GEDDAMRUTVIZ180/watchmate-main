const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');

const app = express();
const server = createServer(app);

// Configure Socket.IO with CORS enabled so the frontend can connect from another origin/port
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const port = process.env.PORT || 8080;

app.use(express.json());

// Root endpoint so visiting the deployed backend URL shows server status
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'WatchMate Signaling Server is running',
    health: '/health',
  });
});

// Health check endpoint to verify the signaling server is running
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Track which rooms each connected socket belongs to (used to notify peers on disconnect)
const userToRoomMap = new Map();

io.on('connection', (socket) => {
  console.log('Socket connected - ' + socket.id);

  // Handle a user joining a 1-on-1 video call room (max 2 participants per room)
  socket.on('room-join', (roomID) => {
    const room = io.sockets.adapter.rooms.get(roomID);

    if (room === undefined) {
      socket.join(roomID);
      socket.emit('room-created');
    } else if (room.size === 1) {
      socket.join(roomID);
      socket.emit('room-joined');
    } else {
      socket.emit('room-full');
      return;
    }

    if (!userToRoomMap.has(socket.id)) {
      userToRoomMap.set(socket.id, new Set([roomID]));
    } else {
      userToRoomMap.get(socket.id).add(roomID);
    }
  });

  // Notify the other peer in the room that the second participant is ready for WebRTC negotiation
  socket.on('ready', (roomID) => {
    socket.to(roomID).emit('ready');
  });

  // Relay WebRTC signaling messages (SDP offers/answers and ICE candidates) to the other peer
  socket.on('message', (message, roomID) => {
    socket.to(roomID).emit('message', message);
  });

  // Sync the MediaStream ID -> content type ('webcam' or 'screen') map to the other peer
  socket.on('id2Content', (id2Content, roomID) => {
    socket.to(roomID).emit('id2Content', id2Content);
  });

  // Notify the other peer when screen sharing stops so they can clear the stage
  socket.on('screen-share-stopped', (roomID) => {
    socket.to(roomID).emit('screen-share-stopped');
  });

  // Relay in-call text chat messages to the other peer in the room
  socket.on('chat-message', (payload, roomID) => {
    socket.to(roomID).emit('chat-message', payload);
  });

  // Sync mic/camera mute state so the remote peer sees muted/camera-off badges
  socket.on('media-state', (state, roomID) => {
    socket.to(roomID).emit('media-state', state);
  });

  // Relay quick emoji reactions during the call
  socket.on('reaction', (emoji, roomID) => {
    socket.to(roomID).emit('reaction', emoji);
  });

  // Notify all rooms the user was part of when they disconnect
  socket.on('disconnect', () => {
    console.log('Socket disconnected - ' + socket.id);
    const rooms = userToRoomMap.get(socket.id);
    if (rooms) {
      rooms.forEach((roomID) => {
        socket.to(roomID).emit('user-disconnected', socket.id);
      });
    }

    userToRoomMap.delete(socket.id);
  });
});

server.listen(port, () => {
  console.log('Server listening at http://localhost:' + port);
});
