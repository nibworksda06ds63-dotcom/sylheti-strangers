const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let waitingUser = null;
const partners = new Map(); // ws -> partnerWs

function send(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getOnlineCount() {
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) count++;
  }
  return count;
}

function broadcastOnlineCount() {
  const payload = { type: 'online_count', count: getOnlineCount() };
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      send(client, payload);
    }
  }
}

function unpair(ws, notifyPartner = true) {
  if (waitingUser === ws) {
    waitingUser = null;
  }
  const partner = partners.get(ws);
  if (partner) {
    partners.delete(ws);
    partners.delete(partner);
    if (notifyPartner) {
      send(partner, { type: 'status', text: 'Stranger disconnected. Click Find Match to chat again.' });
      send(partner, { type: 'unmatched' });
    }
  }
}

function matchUser(ws) {
  unpair(ws, true);
  if (waitingUser && waitingUser !== ws && waitingUser.readyState === WebSocket.OPEN) {
    const partner = waitingUser;
    waitingUser = null;
    partners.set(ws, partner);
    partners.set(partner, ws);
    send(ws, { type: 'matched', text: 'Connected to a stranger! Say hi.' });
    send(partner, { type: 'matched', text: 'Connected to a stranger! Say hi.' });
  } else {
    waitingUser = ws;
    send(ws, { type: 'status', text: 'Waiting for a stranger...' });
  }
}

wss.on('connection', (ws) => {
  broadcastOnlineCount();

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.type === 'find') {
      matchUser(ws);
    } else if (data.type === 'skip') {
      unpair(ws, true);
      send(ws, { type: 'unmatched' });
      send(ws, { type: 'status', text: 'You left the chat. Click Find Match for someone new.' });
    } else if (data.type === 'chat') {
      const partner = partners.get(ws);
      const text = String(data.text || '').trim().slice(0, 500);
      if (partner && text) {
        send(partner, { type: 'chat', text });
      }
    } else if (data.type === 'typing') {
      const partner = partners.get(ws);
      if (partner) {
        send(partner, { type: 'typing', isTyping: Boolean(data.isTyping) });
      }
    }
  });

  ws.on('close', () => {
    unpair(ws, true);
    broadcastOnlineCount();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Wachka server running on port ${PORT}`);
});
