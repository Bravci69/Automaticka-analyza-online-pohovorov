// =============================================================================
// Úložisko nahrávok: priečinky relácií, meta.json, zoznam médií a path guard
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function sanitizeSegment(value, fallback = 'item', maxLen = 48) {
  const ascii = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return ascii || fallback;
}

function parseInterviewDatumMs(datumStr) {
  if (!datumStr) return NaN;
  const normalized = String(datumStr).trim().replace(' ', 'T');
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (match) {
    return new Date(
      parseInt(match[1], 10),
      parseInt(match[2], 10) - 1,
      parseInt(match[3], 10),
      parseInt(match[4], 10),
      parseInt(match[5], 10),
      match[6] ? parseInt(match[6], 10) : 0,
      0
    ).getTime();
  }
  return new Date(normalized).getTime();
}

function formatFolderDateAndTime(datumStr, fallbackMs = Date.now()) {
  const raw = String(datumStr || '').trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
  if (match) return { datePart: match[1], timePart: `${match[2]}-${match[3]}` };
  const parsed = parseInterviewDatumMs(raw);
  const d = new Date(!isNaN(parsed) ? parsed : fallbackMs);
  const pad = n => String(n).padStart(2, '0');
  return {
    datePart: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    timePart: `${pad(d.getHours())}-${pad(d.getMinutes())}`,
  };
}

function formatSessionTimestamp(nowMs) {
  const d = new Date(nowMs);
  const pad = n => String(n).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex');
  return `rec_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${suffix}`;
}

function extensionFromMimeType(mimeType) {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

function inferMediaTypeFromFilename(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  return 'video/webm';
}

function createRecordingStorage({ dbModule, recordingDir, nowFn, rooms }) {
  function resolveRoomFolderName(roomId, interview = null, roomState = null) {
    if (
      roomState
      && roomState.folderName
      && (roomState.recordingState === 'recording' || roomState.recordingState === 'paused' || roomState.files.size > 0)
    ) {
      return roomState.folderName;
    }

    const rec = interview || dbModule.getInterviewByRoomId(roomId);
    if (!rec) return sanitizeSegment(roomId, 'room');

    const candRaw = String(rec.meno_respondenta || '').trim() || 'Kandidat';
    const hrFromFields = `${rec.hr_meno || ''} ${rec.hr_priezvisko || ''}`.trim();
    const activeInterviewer = roomState
      ? Array.from(roomState.participants.values()).find(p => p.isInterviewer)?.name
      : '';
    const hrRaw = String(rec.meno_hr || hrFromFields || activeInterviewer || roomState?.startedBy || 'HR').trim();

    const { datePart, timePart } = formatFolderDateAndTime(rec.datum, nowFn());
    const folderName = `${sanitizeSegment(candRaw, 'Kandidat', 40)}_${datePart}_${timePart}_${sanitizeSegment(hrRaw, 'HR', 40)}`;
    if (roomState) roomState.folderName = folderName;
    return folderName;
  }

  function writeSessionMeta(roomState, interview) {
    if (!roomState.sessionId) return;
    const folderName = resolveRoomFolderName(roomState.roomId, interview, roomState);
    const roomDir = path.join(recordingDir, folderName);
    fs.mkdirSync(roomDir, { recursive: true });

    const filesList = Array.from(roomState.files.values()).filter(f => f.sessionId === roomState.sessionId);
    const payload = {
      sessionId: roomState.sessionId,
      roomId: roomState.roomId,
      interviewId: interview ? interview.id : null,
      titulPozicia: interview ? interview.titul_pozicia : null,
      scheduledAt: interview ? interview.datum : null,
      state: roomState.recordingState,
      trigger: roomState.trigger,
      startedAt: roomState.startedAt,
      pausedAt: roomState.pausedAt,
      stoppedAt: roomState.stoppedAt,
      startedBy: roomState.startedBy,
      stoppedBy: roomState.stoppedBy,
      activeParticipants: Array.from(roomState.participants.values()).map(p => ({
        name: p.name, email: p.matchedEmail, roleTag: p.roleTag,
      })),
      files: filesList.map(f => ({
        fileName: f.fileName, roleTag: f.roleTag, participantName: f.participantName,
        participantEmail: f.participantEmail, mimeType: f.mimeType,
        bytes: f.bytes, chunks: f.chunks, completed: f.completed, updatedAt: f.updatedAt,
      })),
    };

    fs.writeFileSync(path.join(roomDir, `${roomState.sessionId}_meta.json`), JSON.stringify(payload, null, 2), 'utf8');
    if (interview && interview.id) {
      dbModule.setInterviewRecordingPath(interview.id, `recording/${folderName}`);
    }
  }

  function listRoomRecordings(roomId) {
    const roomState = rooms.get(String(roomId || '').trim()) || null;
    const roomDir = path.join(recordingDir, resolveRoomFolderName(roomId, null, roomState));
    if (!fs.existsSync(roomDir)) return [];
    return fs.readdirSync(roomDir)
      .filter(f => f !== '.gitkeep')
      .map(name => {
        const stat = fs.statSync(path.join(roomDir, name));
        return { fileName: name, size: stat.size, updatedAt: stat.mtime.toISOString() };
      });
  }

  function resolveRecordingDirectoryForInterview(interview, analysisRow = null) {
    const baseDir = path.resolve(recordingDir);
    if (analysisRow && analysisRow.zaznam_cesta) {
      const rel = String(analysisRow.zaznam_cesta).replace(/^\/+/, '');
      if (rel.startsWith('recording/')) {
        const sub = rel.slice('recording/'.length);
        const candidate = path.resolve(baseDir, sub);
        if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
          return { dirPath: candidate, relativeDir: `recording/${sub}` };
        }
      }
    }
    const roomState = interview?.room_id ? (rooms.get(String(interview.room_id).trim()) || null) : null;
    const folderName = resolveRoomFolderName(interview?.room_id || '', interview, roomState);
    return { dirPath: path.resolve(baseDir, folderName), relativeDir: `recording/${folderName}` };
  }

  function getInterviewRecordingDetails(interview, analysisRow = null) {
    if (!interview) {
      return { status: 'missing', isBeforeScheduled: false, hasRecordings: false, folderPath: null, sessions: [], files: [] };
    }
    const nowMs = nowFn();
    const scheduledMs = parseInterviewDatumMs(interview.datum);
    const isBeforeScheduled = !isNaN(scheduledMs) && nowMs < scheduledMs;
    const { dirPath, relativeDir } = resolveRecordingDirectoryForInterview(interview, analysisRow);

    const sessions = [];
    const fileMetaMap = new Map();
    const mediaFiles = [];

    if (fs.existsSync(dirPath)) {
      const entries = fs.readdirSync(dirPath).filter(f => f !== '.gitkeep');
      for (const name of entries) {
        if (!name.endsWith('_meta.json')) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(dirPath, name), 'utf8'));
          sessions.push({
            sessionId: parsed.sessionId, trigger: parsed.trigger, state: parsed.state,
            startedAt: parsed.startedAt, pausedAt: parsed.pausedAt, stoppedAt: parsed.stoppedAt,
            startedBy: parsed.startedBy, stoppedBy: parsed.stoppedBy,
          });
          for (const f of (parsed.files || [])) fileMetaMap.set(f.fileName, { meta: f, session: parsed });
        } catch (_) {}
      }

      const rolePriority = { kandidat: 0, hr: 1, kolega: 2, ucastnik: 3 };
      for (const name of entries) {
        if (!/\.(webm|mp4|ogg)$/i.test(name)) continue;
        const stat = fs.statSync(path.join(dirPath, name));
        if (!stat.isFile() || stat.size === 0) continue;

        const linked = fileMetaMap.get(name);
        const fMeta = linked?.meta || {};
        const sMeta = linked?.session || {};
        const mimeType = fMeta.mimeType || inferMediaTypeFromFilename(name);

        let durationSeconds = null;
        if (sMeta.startedAt && sMeta.stoppedAt) {
          const diff = Math.round((new Date(sMeta.stoppedAt).getTime() - new Date(sMeta.startedAt).getTime()) / 1000);
          if (!isNaN(diff) && diff >= 0) durationSeconds = diff;
        }

        mediaFiles.push({
          fileName: name,
          size: stat.size,
          mimeType,
          isAudioOnly: mimeType.startsWith('audio/'),
          roleTag: fMeta.roleTag || (name.includes('_kandidat_') ? 'kandidat' : name.includes('_hr_') ? 'hr' : name.includes('_kolega_') ? 'kolega' : 'ucastnik'),
          participantName: fMeta.participantName || '',
          participantEmail: fMeta.participantEmail || '',
          sessionId: sMeta.sessionId || '',
          startedAt: sMeta.startedAt || null,
          stoppedAt: sMeta.stoppedAt || null,
          trigger: sMeta.trigger || null,
          durationSeconds,
          completed: fMeta.completed !== undefined ? fMeta.completed : true,
          updatedAt: stat.mtime.toISOString(),
        });
      }

      mediaFiles.sort((a, b) => {
        const ra = rolePriority[a.roleTag] ?? 9;
        const rb = rolePriority[b.roleTag] ?? 9;
        return ra !== rb ? ra - rb : new Date(b.updatedAt) - new Date(a.updatedAt);
      });
    }

    const hasRecordings = mediaFiles.length > 0;
    const status = hasRecordings ? 'available' : (isBeforeScheduled ? 'not_started' : 'missing');
    return { status, isBeforeScheduled, scheduledAt: interview.datum, hasRecordings, folderPath: relativeDir, sessions, files: mediaFiles };
  }

  function resolveRecordingFilePath(interview, analysisRow, requestedFileName) {
    if (!interview || !requestedFileName) return null;
    const cleanName = path.basename(String(requestedFileName));
    if (cleanName !== String(requestedFileName) || !/\.(webm|mp4|ogg)$/i.test(cleanName)) return null;
    const { dirPath } = resolveRecordingDirectoryForInterview(interview, analysisRow);
    const resolvedDir = path.resolve(dirPath);
    const fullPath = path.resolve(resolvedDir, cleanName);
    if (!fullPath.startsWith(resolvedDir + path.sep) || !fs.existsSync(fullPath)) return null;
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return null;
    return { fullPath, fileName: cleanName, size: stat.size, mimeType: inferMediaTypeFromFilename(cleanName) };
  }

  return {
    resolveRoomFolderName,
    writeSessionMeta,
    listRoomRecordings,
    getInterviewRecordingDetails,
    resolveRecordingFilePath,
  };
}

module.exports = {
  sanitizeSegment,
  parseInterviewDatumMs,
  formatSessionTimestamp,
  extensionFromMimeType,
  createRecordingStorage,
};
