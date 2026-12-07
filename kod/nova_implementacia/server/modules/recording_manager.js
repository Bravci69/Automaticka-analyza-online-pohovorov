// =============================================================================
// Manažér nahrávania online pohovorov (Stavový automat, SSE a prezencia)
// Bakalárska práca - FIIT STU Bratislava
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeEmail,
  isStaffUser,
  classifyParticipant,
  evaluateRoomAttendance,
} = require('./recording_participants');
const {
  sanitizeSegment,
  parseInterviewDatumMs,
  formatSessionTimestamp,
  extensionFromMimeType,
  createRecordingStorage,
} = require('./recording_storage');

const DEFAULT_RECORDING_DIR = path.join(__dirname, '..', 'recording');
const PRESENCE_TTL_MS = 12000;

function createRecordingManager({
  dbModule,
  recordingDir = DEFAULT_RECORDING_DIR,
  nowFn = () => Date.now(),
} = {}) {
  if (!dbModule) throw new Error('createRecordingManager vyžaduje dbModule');

  fs.mkdirSync(recordingDir, { recursive: true });
  const rooms = new Map();
  const storage = createRecordingStorage({ dbModule, recordingDir, nowFn, rooms });

  function getOrCreateRoom(roomId) {
    const cleanRoom = String(roomId || '').trim();
    if (!rooms.has(cleanRoom)) {
      rooms.set(cleanRoom, {
        roomId: cleanRoom,
        participants: new Map(),
        sseClients: new Set(),
        recordingState: 'waiting',
        manualMode: null,
        sessionId: null,
        trigger: null,
        startedAt: null,
        startedAtMs: null,
        pausedAt: null,
        stoppedAt: null,
        stoppedBy: null,
        startedBy: null,
        accumulatedPauseMs: 0,
        pauseSegmentStartedAtMs: null,
        finalDurationSeconds: 0,
        files: new Map(),
      });
    }
    return rooms.get(cleanRoom);
  }

  function computeElapsedSeconds(roomState, nowMs) {
    if (roomState.recordingState === 'waiting') return 0;
    if (roomState.recordingState === 'stopped') return roomState.finalDurationSeconds || 0;
    if (!roomState.startedAtMs) return 0;
    const refMs = roomState.recordingState === 'paused' && roomState.pauseSegmentStartedAtMs
      ? roomState.pauseSegmentStartedAtMs
      : nowMs;
    return Math.max(0, Math.floor((refMs - roomState.startedAtMs - roomState.accumulatedPauseMs) / 1000));
  }

  function startSessionInternal(roomState, interview, nowMs, trigger, actorUser = null) {
    const actorName = actorUser
      ? (`${actorUser.meno || ''} ${actorUser.priezvisko || ''}`.trim() || actorUser.username)
      : 'SYSTEM';

    roomState.sessionId = formatSessionTimestamp(nowMs);
    roomState.recordingState = 'recording';
    roomState.trigger = trigger;
    roomState.startedAt = new Date(nowMs).toISOString();
    roomState.startedAtMs = nowMs;
    roomState.pausedAt = null;
    roomState.stoppedAt = null;
    roomState.stoppedBy = null;
    roomState.startedBy = actorName;
    roomState.accumulatedPauseMs = 0;
    roomState.pauseSegmentStartedAtMs = null;
    roomState.finalDurationSeconds = 0;

    storage.writeSessionMeta(roomState, interview);
    dbModule.logAudit?.('NAHRÁVANIE_SPUSTENÉ', actorName, `Spustené nahrávanie pohovoru "${roomState.roomId}" (${trigger === 'auto' ? 'automaticky po splnení podmienok' : 'manuálne HR/Admin'}), relácia: ${roomState.sessionId}`);
  }

  function stopSessionInternal(roomState, interview, nowMs, trigger, actorUser = null) {
    if (roomState.recordingState === 'paused' && roomState.pauseSegmentStartedAtMs) {
      roomState.accumulatedPauseMs += Math.max(0, nowMs - roomState.pauseSegmentStartedAtMs);
      roomState.pauseSegmentStartedAtMs = null;
    }
    roomState.finalDurationSeconds = roomState.startedAtMs
      ? Math.max(0, Math.floor((nowMs - roomState.startedAtMs - roomState.accumulatedPauseMs) / 1000))
      : 0;

    const actorName = actorUser
      ? (`${actorUser.meno || ''} ${actorUser.priezvisko || ''}`.trim() || actorUser.username)
      : 'SYSTEM';

    roomState.recordingState = 'stopped';
    roomState.stoppedAt = new Date(nowMs).toISOString();
    roomState.stoppedBy = actorName;

    storage.writeSessionMeta(roomState, interview);
    if (roomState.sessionId) {
      dbModule.logAudit?.('NAHRÁVANIE_ZASTAVENÉ', actorName, `Zastavené nahrávanie pohovoru "${roomState.roomId}" (${trigger}), trvanie: ${roomState.finalDurationSeconds}s, relácia: ${roomState.sessionId}`);
    }
  }

  function broadcastSse(roomState, snapshot) {
    const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
    for (const res of roomState.sseClients) {
      try {
        res.write(payload);
      } catch (_) {
        roomState.sseClients.delete(res);
      }
    }
  }

  function evaluateRoom(roomId) {
    const nowMs = nowFn();
    const roomState = getOrCreateRoom(roomId);
    for (const [cid, p] of roomState.participants.entries()) {
      if (nowMs - p.lastSeen > PRESENCE_TTL_MS) roomState.participants.delete(cid);
    }

    const interview = dbModule.getInterviewByRoomId(roomState.roomId);
    const active = Array.from(roomState.participants.values());
    const attendance = evaluateRoomAttendance(dbModule, interview, active, nowMs, parseInterviewDatumMs);

    const prevState = roomState.recordingState;
    const prevSession = roomState.sessionId;

    if (active.length === 0) {
      if (roomState.recordingState === 'recording' || roomState.recordingState === 'paused') {
        stopSessionInternal(roomState, interview, nowMs, 'all_left');
      }
      if (roomState.manualMode === null) roomState.recordingState = 'waiting';
    } else if (roomState.recordingState === 'waiting' && roomState.manualMode === null && attendance.autoConditionsMet) {
      startSessionInternal(roomState, interview, nowMs, 'auto');
    }

    const folderName = storage.resolveRoomFolderName(roomState.roomId, interview, roomState);
    const snapshot = {
      roomId: roomState.roomId,
      recordingDir: `recording/${folderName}`,
      state: roomState.recordingState,
      manualMode: roomState.manualMode,
      sessionId: roomState.sessionId,
      trigger: roomState.trigger,
      startedAt: roomState.startedAt,
      pausedAt: roomState.pausedAt,
      stoppedAt: roomState.stoppedAt,
      elapsedSeconds: computeElapsedSeconds(roomState, nowMs),
      scheduledAt: interview ? interview.datum : null,
      attendance: {
        activeCount: attendance.activeParticipants.length,
        interviewerPresent: attendance.interviewerPresent,
        candidatePresent: attendance.candidatePresent,
        requiredColleagues: attendance.requiredColleagues,
        missingColleagues: attendance.missingColleagues,
        timeReached: attendance.timeReached,
        autoConditionsMet: attendance.autoConditionsMet,
        waitingFor: attendance.waitingFor,
        participants: attendance.activeParticipants.map(p => ({ name: p.name, email: p.matchedEmail, roleTag: p.roleTag })),
      },
      files: Array.from(roomState.files.values()).map(f => ({
        fileName: f.fileName, roleTag: f.roleTag, participantName: f.participantName, bytes: f.bytes, completed: f.completed,
      })),
    };

    if (prevState !== roomState.recordingState || prevSession !== roomState.sessionId) {
      broadcastSse(roomState, snapshot);
    }
    return snapshot;
  }

  function registerPresence(roomId, { clientId, authUser = null, name = '', email = '', inviteeEmail = '', autoJoin = false } = {}) {
    if (!clientId) throw Object.assign(new Error('Chýba clientId účastníka.'), { statusCode: 400 });
    const nowMs = nowFn();
    const roomState = getOrCreateRoom(roomId);
    const interview = dbModule.getInterviewByRoomId(roomState.roomId);
    const info = classifyParticipant(dbModule, interview, { authUser, name, email, inviteeEmail, autoJoin });
    const existing = roomState.participants.get(clientId);

    roomState.participants.set(clientId, {
      clientId,
      name: info.displayName,
      email: normalizeEmail(email || inviteeEmail),
      matchedEmail: info.matchedEmail,
      roleTag: info.roleTag,
      isInterviewer: info.isInterviewer,
      isCandidate: info.isCandidate,
      isColleague: info.isColleague,
      joinedAt: existing ? existing.joinedAt : nowMs,
      lastSeen: nowMs,
    });

    const snapshot = evaluateRoom(roomId);
    return {
      ...snapshot,
      participant: {
        clientId, roleTag: info.roleTag, canControlRecording: info.canControlRecording,
        displayName: info.displayName, email: info.matchedEmail,
      },
    };
  }

  function unregisterPresence(roomId, clientId) {
    const roomState = getOrCreateRoom(roomId);
    if (clientId) roomState.participants.delete(clientId);
    return evaluateRoom(roomId);
  }

  function resumeFromPause(roomState, interview, nowMs) {
    roomState.accumulatedPauseMs += roomState.pauseSegmentStartedAtMs
      ? Math.max(0, nowMs - roomState.pauseSegmentStartedAtMs)
      : 0;
    roomState.pauseSegmentStartedAtMs = null;
    roomState.recordingState = 'recording';
    roomState.manualMode = 'started';
    roomState.pausedAt = null;
    storage.writeSessionMeta(roomState, interview);
  }

  function controlRecording(roomId, { authUser = null, action = '' } = {}) {
    if (!isStaffUser(authUser)) {
      throw Object.assign(new Error('Manuálne ovládanie nahrávania je povolené iba pre HR admina alebo Superadmina.'), { statusCode: 403 });
    }
    if (!['start', 'pause', 'resume', 'stop'].includes(action)) {
      throw Object.assign(new Error(`Neznáma akcia nahrávania: ${action}`), { statusCode: 400 });
    }

    const nowMs = nowFn();
    const roomState = getOrCreateRoom(roomId);
    const interview = dbModule.getInterviewByRoomId(roomState.roomId);

    if (action === 'start' || action === 'resume') {
      if (roomState.recordingState === 'paused') {
        resumeFromPause(roomState, interview, nowMs);
      } else if (roomState.recordingState !== 'recording') {
        roomState.manualMode = 'started';
        startSessionInternal(roomState, interview, nowMs, 'manual', authUser);
      }
    } else if (action === 'pause') {
      if (roomState.recordingState !== 'recording') {
        throw Object.assign(new Error('Nahrávanie momentálne nebeží.'), { statusCode: 400 });
      }
      roomState.recordingState = 'paused';
      roomState.manualMode = 'paused';
      roomState.pausedAt = new Date(nowMs).toISOString();
      roomState.pauseSegmentStartedAtMs = nowMs;
      storage.writeSessionMeta(roomState, interview);
    } else if (action === 'stop') {
      if (roomState.recordingState === 'recording' || roomState.recordingState === 'paused') {
        roomState.manualMode = 'stopped';
        stopSessionInternal(roomState, interview, nowMs, 'manual', authUser);
      } else {
        roomState.manualMode = 'stopped';
        roomState.recordingState = 'stopped';
      }
    }

    const snapshot = evaluateRoom(roomId);
    broadcastSse(roomState, snapshot);
    return snapshot;
  }

  function appendChunk(roomId, { sessionId, clientId, roleTag = 'ucastnik', name = 'ucastnik', email = '', mimeType = 'video/webm', isFinal = false } = {}, buffer = Buffer.alloc(0)) {
    if (!sessionId || !clientId) throw Object.assign(new Error('Chýba sessionId alebo clientId.'), { statusCode: 400 });
    const nowMs = nowFn();
    const roomState = getOrCreateRoom(roomId);
    const interview = dbModule.getInterviewByRoomId(roomState.roomId);

    const folderName = storage.resolveRoomFolderName(roomId, interview, roomState);
    const safeSession = sanitizeSegment(sessionId, 'rec');
    const safeRole = sanitizeSegment(roleTag, 'ucastnik');
    const safeName = sanitizeSegment(name, 'ucastnik');
    const safeClient = sanitizeSegment(clientId, 'c').slice(-6);
    const fileKey = `${safeSession}:${clientId}`;

    let fileEntry = roomState.files.get(fileKey);
    if (!fileEntry) {
      const fileName = `${safeSession}_${safeRole}_${safeName}_${safeClient}.${extensionFromMimeType(mimeType)}`;
      fileEntry = {
        sessionId, fileName, roleTag: safeRole, participantName: String(name || '').trim(),
        participantEmail: normalizeEmail(email), mimeType, bytes: 0, chunks: 0,
        completed: false, updatedAt: new Date(nowMs).toISOString(),
      };
      roomState.files.set(fileKey, fileEntry);
    }

    const roomDir = path.join(recordingDir, folderName);
    fs.mkdirSync(roomDir, { recursive: true });
    if (Buffer.isBuffer(buffer) && buffer.length > 0) {
      fs.appendFileSync(path.join(roomDir, fileEntry.fileName), buffer);
      fileEntry.bytes += buffer.length;
      fileEntry.chunks += 1;
    }

    if (isFinal) fileEntry.completed = true;
    fileEntry.updatedAt = new Date(nowMs).toISOString();
    if (!roomState.sessionId) roomState.sessionId = sessionId;
    storage.writeSessionMeta(roomState, interview);

    return {
      ok: true,
      fileName: fileEntry.fileName,
      bytes: fileEntry.bytes,
      chunks: fileEntry.chunks,
      completed: fileEntry.completed,
      relativePath: `recording/${folderName}/${fileEntry.fileName}`,
    };
  }

  return {
    recordingDir,
    parseInterviewDatumMs,
    getStatus: evaluateRoom,
    registerPresence,
    unregisterPresence,
    controlRecording,
    appendChunk,
    addSseClient: (roomId, res) => { const rs = getOrCreateRoom(roomId); rs.sseClients.add(res); return rs; },
    removeSseClient: (roomId, res) => { const rs = rooms.get(String(roomId || '').trim()); if (rs) rs.sseClients.delete(res); },
    tickAllRooms: () => {
      for (const roomId of rooms.keys()) {
        try { evaluateRoom(roomId); } catch (err) { console.warn(`[Recording] Chyba v tick pre ${roomId}:`, err.message); }
      }
    },
    listRoomRecordings: storage.listRoomRecordings,
    getInterviewRecordingDetails: storage.getInterviewRecordingDetails,
    resolveRecordingFilePath: storage.resolveRecordingFilePath,
  };
}

module.exports = {
  createRecordingManager,
  parseInterviewDatumMs,
  DEFAULT_RECORDING_DIR,
};
