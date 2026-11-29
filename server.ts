import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createBrightHallApp,
  formatServerTime,
  serializePoll,
  type ChatMessage,
  type ParticipantRole,
  type PollOption,
  type RoomParticipant,
  type RoomState,
  type VerifiedSessionToken,
  type VoicePresetId,
  type WhiteboardStroke,
} from './src/server/app.ts';
import { sanitizeAvatarUrl } from './src/utils/classroom.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const serverHolder: {
    wss?: WebSocketServer;
    wsOnlineUsers: Map<WebSocket, { name: string; avatarUrl?: string; role?: string }>;
  } = {
    wsOnlineUsers: new Map(),
  };

  const broadcastGlobal = (event: Record<string, unknown>) => {
    const wss = serverHolder.wss;
    if (!wss) return;
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  const broadcastToRoom = (room: RoomState, event: Record<string, unknown>, excludeId?: string) => {
    const payload = JSON.stringify(event);
    for (const [peerId, sock] of room.sockets.entries()) {
      if (excludeId && peerId === excludeId) continue;
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  };

  const getOnlineNameSet = () => {
    const set = new Set<string>();
    for (const info of serverHolder.wsOnlineUsers.values()) {
      if (info.name) set.add(info.name.toLowerCase());
    }
    return set;
  };

  const ctx = createBrightHallApp({
    onBroadcastGlobal: broadcastGlobal,
    onBroadcastRoom: broadcastToRoom,
    getOnlineNameSet,
  });

  const { app } = ctx;
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  serverHolder.wss = wss;

  // WebSocket Room & WebRTC Signaling Server
  wss.on('connection', (ws) => {
    let currentRoom: RoomState | null = null;
    let currentClientId: string | null = null;
    let wsAuth: VerifiedSessionToken | null = null;

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type ?? '');

      if (type === 'presence:identify') {
        const name = String(msg.name ?? '').trim().slice(0, 80);
        if (name.length >= 2) {
          const avatarUrl = sanitizeAvatarUrl(msg.avatarUrl);
          const role = typeof msg.role === 'string' ? msg.role : 'Student';
          serverHolder.wsOnlineUsers.set(ws, { name, avatarUrl, role });
          broadcastGlobal({ type: 'contacts:updated', contacts: ctx.buildMergedContacts() });
        }
        return;
      }

      if (type === 'call:invite') {
        const callId = String(msg.callId ?? `call-${Date.now()}`).trim();
        const callerName = String(msg.callerName ?? '').trim().slice(0, 80);
        const callerAvatar = sanitizeAvatarUrl(msg.callerAvatar);
        const callerRole = String(msg.callerRole ?? 'Student').slice(0, 20);
        const calleeName = String(msg.calleeName ?? '').trim().slice(0, 80);
        const callType = msg.callType === 'video' ? 'video' : 'audio';
        if (!callerName || !calleeName) return;

        let delivered = 0;
        const targetLower = calleeName.toLowerCase();
        for (const [sock, info] of serverHolder.wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === targetLower) {
            sock.send(
              JSON.stringify({
                type: 'call:incoming',
                callId,
                callerName,
                callerAvatar,
                callerRole,
                callType,
              })
            );
            delivered += 1;
          }
        }
        if (delivered > 0) {
          ws.send(JSON.stringify({ type: 'call:ringing', callId, calleeName }));
        } else {
          ws.send(
            JSON.stringify({
              type: 'call:peer-offline',
              callId,
              calleeName,
              message: `${calleeName} is currently offline. Send a direct message and they will see it when they connect.`,
            })
          );
        }
        return;
      }

      if (type === 'call:accept') {
        const callId = String(msg.callId ?? '').trim();
        const callerName = String(msg.callerName ?? '').trim();
        const calleeName = String(msg.calleeName ?? '').trim();
        const calleeAvatar = sanitizeAvatarUrl(msg.calleeAvatar);
        if (!callId || !callerName) return;
        const callerLower = callerName.toLowerCase();
        for (const [sock, info] of serverHolder.wsOnlineUsers.entries()) {
          if (sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === callerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:accepted',
                callId,
                calleeName,
                calleeAvatar,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:decline') {
        const callId = String(msg.callId ?? '').trim();
        const callerName = String(msg.callerName ?? '').trim();
        const calleeName = String(msg.calleeName ?? '').trim();
        const reason = String(msg.reason ?? 'Call declined.').slice(0, 140);
        if (!callId || !callerName) return;
        const callerLower = callerName.toLowerCase();
        for (const [sock, info] of serverHolder.wsOnlineUsers.entries()) {
          if (sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === callerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:declined',
                callId,
                calleeName,
                reason,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:end') {
        const callId = String(msg.callId ?? '').trim();
        const peerName = String(msg.peerName ?? '').trim();
        const senderName = String(msg.senderName ?? '').trim();
        if (!callId || !peerName) return;
        const peerLower = peerName.toLowerCase();
        for (const [sock, info] of serverHolder.wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === peerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:ended',
                callId,
                senderName,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:signal') {
        const callId = String(msg.callId ?? '').trim();
        const toName = String(msg.toName ?? '').trim();
        const fromName = String(msg.fromName ?? '').trim();
        if (!callId || !toName || !fromName) return;
        const targetLower = toName.toLowerCase();
        for (const [sock, info] of serverHolder.wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === targetLower) {
            sock.send(
              JSON.stringify({
                type: 'call:signal',
                callId,
                fromName,
                signalType: msg.signalType,
                payload: msg.payload,
              })
            );
          }
        }
        return;
      }

      if (type === 'dm:send') {
        const dmMsg = msg.message as Record<string, unknown> | undefined;
        if (!dmMsg) return;
        ctx.appendDirectMessage({
          senderName: String(dmMsg.senderName ?? ''),
          senderRole: String(dmMsg.senderRole ?? 'Student'),
          senderAvatar: typeof dmMsg.senderAvatar === 'string' ? dmMsg.senderAvatar : undefined,
          recipientName: String(dmMsg.recipientName ?? ''),
          recipientAvatar: typeof dmMsg.recipientAvatar === 'string' ? dmMsg.recipientAvatar : undefined,
          text: String(dmMsg.text ?? ''),
        });
        return;
      }

      if (type === 'room:join') {
        const roomCode = String(msg.roomCode ?? '').trim().toUpperCase();
        const clientId = String(msg.clientId ?? '').trim();
        const participant = msg.participant as RoomParticipant | undefined;
        if (!roomCode || !clientId || !participant) return;

        const tokenStr = typeof msg.authToken === 'string' ? msg.authToken : undefined;
        wsAuth = ctx.verifySessionTokenRaw(tokenStr);

        currentRoom = ctx.getOrCreateRoom(roomCode);
        currentClientId = clientId;

        if (currentRoom.participants.size === 0) {
          currentRoom.startedAt = Date.now();
        }

        const canActAsTeacher = Boolean(
          wsAuth && (wsAuth.accountRole === 'admin' || wsAuth.accountRole === 'teacher')
        );
        const assignedRole: ParticipantRole =
          canActAsTeacher && participant.role === 'Instructor' ? 'Instructor' : 'Student';

        const requestedName = String(participant.name ?? 'Participant').trim().slice(0, 60);
        const ownerTeacherName = ctx.getStoredAdminAuth()?.adminName ?? 'Lead Instructor';
        const isSpoofingOwnerTeacher =
          !wsAuth?.canSwitchOwnerProfiles &&
          requestedName.toUpperCase() === ownerTeacherName.toUpperCase();
        const assignedName = isSpoofingOwnerTeacher
          ? 'Student Guest'
          : requestedName || 'Participant';

        const cleanParticipant: RoomParticipant = {
          id: clientId,
          name: assignedName,
          role: assignedRole,
          isMuted: Boolean(participant.isMuted),
          isCameraOn: Boolean(participant.isCameraOn),
          isHandRaised: Boolean(participant.isHandRaised),
          isSpeaking: Boolean(participant.isSpeaking),
          isScreenSharing: false,
          voiceMode: 'off',
          avatarUrl: sanitizeAvatarUrl(participant.avatarUrl),
          initials: String(participant.initials ?? 'ST').slice(0, 3),
          accentHue: String(participant.accentHue ?? '#FFD426'),
        };

        currentRoom.participants.set(clientId, cleanParticipant);
        currentRoom.sockets.set(clientId, ws);

        ws.send(
          JSON.stringify({
            type: 'room:sync',
            ...ctx.serializeRoomSnapshot(currentRoom),
          })
        );

        broadcastToRoom(
          currentRoom,
          {
            type: 'room:participant-joined',
            participant: cleanParticipant,
            participants: Array.from(currentRoom.participants.values()),
          },
          clientId
        );
        return;
      }

      if (!currentRoom || !currentClientId) return;

      if (type === 'participant:update') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing) return;
        const patch = (msg.patch ?? {}) as Partial<RoomParticipant>;
        const updated: RoomParticipant = {
          ...existing,
          isMuted: typeof patch.isMuted === 'boolean' ? patch.isMuted : existing.isMuted,
          isCameraOn: typeof patch.isCameraOn === 'boolean' ? patch.isCameraOn : existing.isCameraOn,
          isHandRaised:
            typeof patch.isHandRaised === 'boolean' ? patch.isHandRaised : existing.isHandRaised,
          isSpeaking: typeof patch.isSpeaking === 'boolean' ? patch.isSpeaking : existing.isSpeaking,
        };
        currentRoom.participants.set(currentClientId, updated);
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'participant:switch-role') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing) return;

        if (typeof msg.authToken === 'string') {
          wsAuth = ctx.verifySessionTokenRaw(msg.authToken);
        }
        if (!wsAuth?.canSwitchOwnerProfiles) {
          ws.send(
            JSON.stringify({
              type: 'room:error',
              error: 'Only the authorized owner can switch profiles.',
            })
          );
          return;
        }

        const nextRole: ParticipantRole = msg.role === 'Instructor' ? 'Instructor' : 'Student';
        const nextName =
          typeof msg.name === 'string' && msg.name.trim().length >= 2
            ? msg.name.trim().slice(0, 60)
            : existing.name;
        const nextInitials =
          typeof msg.initials === 'string' && msg.initials.trim().length >= 1
            ? msg.initials.trim().slice(0, 3)
            : existing.initials;
        let screenCleared = false;
        if (nextRole !== 'Instructor' && currentRoom.screenSharerId === currentClientId) {
          currentRoom.screenSharerId = null;
          currentRoom.screenStreamId = null;
          screenCleared = true;
        }
        const updated: RoomParticipant = {
          ...existing,
          name: nextName,
          initials: nextInitials,
          role: nextRole,
          isScreenSharing: nextRole === 'Instructor' ? existing.isScreenSharing : false,
          voiceMode: nextRole === 'Instructor' ? existing.voiceMode ?? 'off' : 'off',
        };
        currentRoom.participants.set(currentClientId, updated);
        if (screenCleared) {
          broadcastToRoom(currentRoom, {
            type: 'room:screen-state',
            screenSharerId: null,
            screenStreamId: null,
            participants: Array.from(currentRoom.participants.values()),
          });
        } else {
          broadcastToRoom(currentRoom, {
            type: 'room:participants',
            participants: Array.from(currentRoom.participants.values()),
          });
        }
        return;
      }

      if (type === 'participant:voice-mode') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing || existing.role !== 'Instructor') return;
        const allowedModes: VoicePresetId[] = ['off', 'soft-girl', 'bright-girl', 'sweet-high'];
        const requested = String(msg.voiceMode ?? 'off') as VoicePresetId;
        const voiceMode: VoicePresetId = allowedModes.includes(requested) ? requested : 'off';
        currentRoom.participants.set(currentClientId, { ...existing, voiceMode });
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'screen:state') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me) return;

        const isSharing = Boolean(msg.isSharing);
        const streamId = typeof msg.streamId === 'string' ? msg.streamId : null;

        currentRoom.screenSharerId = isSharing ? currentClientId : null;
        currentRoom.screenStreamId = isSharing ? streamId : null;

        for (const [pid, p] of currentRoom.participants.entries()) {
          currentRoom.participants.set(pid, {
            ...p,
            isScreenSharing: isSharing && pid === currentClientId,
          });
        }

        broadcastToRoom(currentRoom, {
          type: 'room:screen-state',
          screenSharerId: currentRoom.screenSharerId,
          screenStreamId: currentRoom.screenStreamId,
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'chat:send') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me) return;
        const rawText = String(msg.text ?? '').trim();
        const msgId = String(msg.id ?? `msg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`);
        if (!rawText) return;
        if (currentRoom.messages.some((m) => m.id === msgId)) return;

        const chatMsg: ChatMessage = {
          id: msgId,
          senderId: currentClientId,
          senderName: me.name,
          senderRole: me.role,
          text: rawText.slice(0, 800),
          timestamp: formatServerTime(),
        };
        currentRoom.messages.push(chatMsg);
        if (currentRoom.messages.length > 200) {
          currentRoom.messages = currentRoom.messages.slice(-200);
        }

        broadcastToRoom(currentRoom, {
          type: 'chat:message',
          message: chatMsg,
        });
        return;
      }

      if (type === 'poll:vote') {
        const optionId = String(msg.optionId ?? '');
        if (!currentRoom.poll || !currentRoom.poll.options.some((o) => o.id === optionId)) return;
        currentRoom.pollVotes.set(currentClientId, optionId);
        broadcastToRoom(currentRoom, {
          type: 'poll:updated',
          poll: serializePoll(currentRoom),
        });
        return;
      }

      if (type === 'poll:create') {
        const question = String(msg.question ?? '').trim();
        const rawOptions = Array.isArray(msg.options) ? msg.options : [];
        const cleanOptions: PollOption[] = rawOptions
          .map((o, idx) => ({
            id: `opt-${idx + 1}`,
            label: String((o as { label?: string }).label ?? '').trim(),
            votes: 0,
          }))
          .filter((o) => o.label.length > 0);

        if (question.length < 4 || cleanOptions.length < 2) return;
        currentRoom.poll = {
          id: `poll-${Date.now()}`,
          question,
          options: cleanOptions,
        };
        currentRoom.pollVotes.clear();
        broadcastToRoom(currentRoom, {
          type: 'poll:updated',
          poll: serializePoll(currentRoom),
        });
        return;
      }

      if (type === 'whiteboard:stroke') {
        const stroke = msg.stroke as WhiteboardStroke | undefined;
        if (!stroke || !stroke.id || !Array.isArray(stroke.points)) return;
        if (currentRoom.strokes.some((s) => s.id === stroke.id)) return;
        currentRoom.strokes.push(stroke);
        broadcastToRoom(
          currentRoom,
          {
            type: 'whiteboard:stroke',
            stroke,
          },
          currentClientId
        );
        return;
      }

      if (type === 'whiteboard:undo') {
        if (currentRoom.strokes.length > 0) {
          currentRoom.strokes.pop();
          broadcastToRoom(currentRoom, {
            type: 'whiteboard:sync',
            strokes: currentRoom.strokes,
          });
        }
        return;
      }

      if (type === 'whiteboard:clear') {
        currentRoom.strokes = [];
        broadcastToRoom(currentRoom, {
          type: 'whiteboard:sync',
          strokes: currentRoom.strokes,
        });
        return;
      }

      if (type === 'reaction:send') {
        const me = currentRoom.participants.get(currentClientId);
        const emoji = String(msg.emoji ?? '').slice(0, 8);
        const id = String(msg.id ?? `react-${Date.now()}`);
        const leftPercent = Number(msg.leftPercent ?? 50);
        if (!me || !emoji) return;
        broadcastToRoom(currentRoom, {
          type: 'reaction:event',
          reaction: {
            id,
            emoji,
            senderName: me.name,
            leftPercent: Math.max(12, Math.min(85, leftPercent)),
          },
        });
        return;
      }

      if (type === 'instructor:mute-all') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me || me.role !== 'Instructor') return;
        for (const [pid, p] of currentRoom.participants.entries()) {
          if (p.role === 'Student') {
            currentRoom.participants.set(pid, { ...p, isMuted: true, isSpeaking: false });
          }
        }
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        broadcastToRoom(
          currentRoom,
          {
            type: 'instructor:muted-students',
          },
          currentClientId
        );
        return;
      }

      if (type === 'instructor:lower-hands') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me || me.role !== 'Instructor') return;
        for (const [pid, p] of currentRoom.participants.entries()) {
          currentRoom.participants.set(pid, { ...p, isHandRaised: false });
        }
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'webrtc:signal') {
        const toId = String(msg.toId ?? '');
        const targetSocket = currentRoom.sockets.get(toId);
        if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
          targetSocket.send(
            JSON.stringify({
              type: 'webrtc:signal',
              fromId: currentClientId,
              signalType: msg.signalType,
              payload: msg.payload,
            })
          );
        }
      }
    });

    ws.on('close', () => {
      if (serverHolder.wsOnlineUsers.has(ws)) {
        serverHolder.wsOnlineUsers.delete(ws);
        broadcastGlobal({ type: 'contacts:updated', contacts: ctx.buildMergedContacts() });
      }
      if (!currentRoom || !currentClientId) return;
      currentRoom.participants.delete(currentClientId);
      currentRoom.sockets.delete(currentClientId);

      let screenChanged = false;
      if (currentRoom.screenSharerId === currentClientId) {
        currentRoom.screenSharerId = null;
        currentRoom.screenStreamId = null;
        screenChanged = true;
      }

      broadcastToRoom(currentRoom, {
        type: 'room:participant-left',
        participantId: currentClientId,
        participants: Array.from(currentRoom.participants.values()),
        ...(screenChanged ? { screenSharerId: null, screenStreamId: null } : {}),
      });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`BrightHall server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BrightHall server:', err);
  process.exit(1);
});
