import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addRegistrationOption,
  buildInviteUrl,
  calculatePollResults,
  canActorSwitchOwnerProfiles,
  canUserShareScreen,
  createChatMessage,
  filterClasses,
  filterContactsForMessaging,
  formatDuration,
  formatMeetingCode,
  getConversationMessages,
  getInitials,
  getProfileForRole,
  isScreenTrackEvent,
  isSystemScreenShareBlock,
  nextUnreadChatCount,
  normalizeRegistrationOptions,
  parseApiJsonPayload,
  parseRoomFromSearch,
  PROFILE_PRESETS,
  removeRegistrationOption,
  renameRegistrationOption,
  sanitizeAvatarUrl,
  sortParticipants,
  validateAdminPasscode,
  validateAnnouncementForm,
  validateManagedUserForm,
  validateMeetingCode,
  validateProfileInput,
  validateScheduleForm,
} from './classroom';
import { semitonesToPitchFactor, VOICE_PRESETS } from './voiceChanger';
import type { ClassPoll, ClassSession, Participant } from '../types/classroom';

test('formatMeetingCode and validateMeetingCode normalize user codes properly', () => {
  assert.equal(formatMeetingCode('bio20491'), 'BIO-204-91');
  assert.equal(formatMeetingCode('cs 101'), 'CS1-01');

  const empty = validateMeetingCode('   ');
  assert.equal(empty.valid, false);

  const short = validateMeetingCode('ab1');
  assert.equal(short.valid, false);

  const valid = validateMeetingCode('bh 402 91');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, 'BH4-029-1');
});

test('canUserShareScreen permits all roles to share screen', () => {
  assert.equal(canUserShareScreen('Instructor'), true);
  assert.equal(canUserShareScreen('Student'), true);
});

test('buildInviteUrl and parseRoomFromSearch roundtrip room codes cleanly', () => {
  const url = buildInviteUrl('https://brighthall.example/', 'des-301-9a');
  assert.equal(url, 'https://brighthall.example/?room=DES-301-9A');

  assert.equal(parseRoomFromSearch('?room=DES-301-9A'), 'DES-301-9A');
  assert.equal(parseRoomFromSearch('?room=ab'), null);
  assert.equal(parseRoomFromSearch(''), null);
});

test('formatDuration formats MM:SS and HH:MM:SS with leading zeros', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(3661), '01:01:01');
  assert.equal(formatDuration(-10), '00:00');
});

test('sortParticipants prioritizes screen sharer, Instructor, raised hands, active speaker, then self', () => {
  const list: Participant[] = [
    {
      id: '3',
      name: 'Zara',
      role: 'Student',
      isMuted: true,
      isCameraOn: true,
      isHandRaised: false,
      isSpeaking: false,
      initials: 'ZA',
      accentHue: '#2563EB',
    },
    {
      id: '2',
      name: 'Maya',
      role: 'Student',
      isMuted: false,
      isCameraOn: true,
      isHandRaised: true,
      isSpeaking: false,
      initials: 'MA',
      accentHue: '#2563EB',
    },
    {
      id: '1',
      name: 'Prof. Elena Vance',
      role: 'Instructor',
      isMuted: false,
      isCameraOn: true,
      isHandRaised: false,
      isSpeaking: true,
      isScreenSharing: true,
      initials: 'EV',
      accentHue: '#FFD426',
    },
  ];

  const sorted = sortParticipants(list);
  assert.deepEqual(
    sorted.map((p) => p.id),
    ['1', '2', '3']
  );
});

test('calculatePollResults computes accurate vote totals and percentages', () => {
  const poll: ClassPoll = {
    id: 'poll-1',
    question: 'Which topic next?',
    options: [
      { id: 'a', label: 'Grid Systems', votes: 3 },
      { id: 'b', label: 'Color Contrast', votes: 1 },
    ],
  };

  const summary = calculatePollResults(poll);
  assert.equal(summary.totalVotes, 4);
  assert.equal(summary.results[0].percentage, 75);
  assert.equal(summary.results[1].percentage, 25);

  const emptyPoll: ClassPoll = {
    id: 'poll-2',
    question: 'Empty?',
    options: [
      { id: 'a', label: 'Yes', votes: 0 },
      { id: 'b', label: 'No', votes: 0 },
    ],
  };
  assert.equal(calculatePollResults(emptyPoll).totalVotes, 0);
  assert.equal(calculatePollResults(emptyPoll).results[0].percentage, 0);
});

test('filterClasses filters by subject and search query', () => {
  const sessions: ClassSession[] = [
    {
      id: '1',
      code: 'DES-301',
      title: 'Visual Systems Studio',
      instructor: 'Prof. Elena Vance',
      subject: 'Design',
      scheduleLabel: 'Live Now',
      durationMinutes: 60,
      enrolledCount: 28,
      status: 'live',
      description: 'Typography and layout systems.',
    },
    {
      id: '2',
      code: 'MTH-210',
      title: 'Linear Algebra Workshop',
      instructor: 'Dr. Omar Hassan',
      subject: 'Mathematics',
      scheduleLabel: 'Today · 3:00 PM',
      durationMinutes: 75,
      enrolledCount: 34,
      status: 'upcoming',
      description: 'Eigenvalues and vector transformations.',
    },
  ];

  assert.equal(filterClasses(sessions, 'All', '').length, 2);
  assert.equal(filterClasses(sessions, 'Design', '').length, 1);
  assert.equal(filterClasses(sessions, 'All', 'omar').length, 1);
  assert.equal(filterClasses(sessions, 'Mathematics', 'Visual').length, 0);
});

test('validateScheduleForm catches invalid inputs and passes valid ones', () => {
  const invalid = validateScheduleForm({
    title: 'Hi',
    instructor: '',
    subject: 'Design',
    scheduleLabel: '',
    durationMinutes: 5,
    description: 'short',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.instructor);
  assert.ok(invalid.errors.scheduleLabel);
  assert.ok(invalid.errors.durationMinutes);
  assert.ok(invalid.errors.description);

  const valid = validateScheduleForm({
    title: 'Modern Typography Seminar',
    instructor: 'Prof. Elena Vance',
    subject: 'Design',
    scheduleLabel: 'Tomorrow · 10:00 AM',
    durationMinutes: 60,
    description: 'Interactive critique on editorial layout hierarchy.',
  });
  assert.equal(valid.valid, true);
});

test('createChatMessage trims text, rejects blanks, and computes initials', () => {
  assert.equal(getInitials('Maya Lin'), 'ML');
  assert.equal(getInitials('Elena'), 'EL');
  assert.equal(getInitials('Prof. Elena Vance'), 'EV');

  const blank = createChatMessage({
    senderName: 'Maya',
    senderRole: 'Student',
    text: '   ',
  });
  assert.equal(blank, null);

  const msg = createChatMessage({
    senderName: 'Maya Lin',
    senderRole: 'Student',
    text: '  Great diagram!  ',
    now: new Date('2026-11-28T14:05:00'),
  });
  assert.ok(msg);
  assert.equal(msg.text, 'Great diagram!');
  assert.equal(msg.timestamp, '2:05 PM');
});

test('validateAnnouncementForm validates title, message, and author', () => {
  const invalid = validateAnnouncementForm({
    title: 'Hi',
    message: 'No',
    author: '',
    priority: 'Normal',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.message);
  assert.ok(invalid.errors.author);

  const valid = validateAnnouncementForm({
    title: 'Midterm Studio Review Schedule',
    message: 'Please upload your layout boards before Friday at 5 PM.',
    author: 'Prof. Elena Vance',
    priority: 'Important',
  });
  assert.equal(valid.valid, true);
});

test('semitonesToPitchFactor and VOICE_PRESETS cover girl voice changer modes', () => {
  assert.equal(semitonesToPitchFactor(0), 1);
  assert.equal(semitonesToPitchFactor(12), 2);
  assert.ok(semitonesToPitchFactor(5) > 1.3 && semitonesToPitchFactor(5) < 1.35);

  const ids = VOICE_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ['off', 'soft-girl', 'bright-girl', 'sweet-high']);
});

test('isScreenTrackEvent accurately distinguishes screen share streams from camera streams', () => {
  assert.equal(
    isScreenTrackEvent({
      streamId: 'screen-123',
      trackKind: 'video',
      trackLabel: 'web-contents-media-stream://tab',
      peerId: 'inst-1',
      screenSharerId: 'inst-1',
      expectedScreenStreamId: 'screen-123',
      knownCameraStreamId: 'cam-1',
    }),
    true
  );

  // Even before screenStreamId arrives, a new video stream from the sharer that differs from camera is detected
  assert.equal(
    isScreenTrackEvent({
      streamId: 'screen-999',
      trackKind: 'video',
      trackLabel: 'Window 2',
      peerId: 'inst-1',
      screenSharerId: 'inst-1',
      expectedScreenStreamId: null,
      knownCameraStreamId: 'cam-1',
    }),
    true
  );

  // Camera stream from the same peer is not misidentified
  assert.equal(
    isScreenTrackEvent({
      streamId: 'cam-1',
      trackKind: 'video',
      trackLabel: 'FaceTime HD Camera',
      peerId: 'inst-1',
      screenSharerId: 'inst-1',
      expectedScreenStreamId: 'screen-123',
      knownCameraStreamId: 'cam-1',
    }),
    false
  );
});

test('nextUnreadChatCount increments only when chat is closed and message is from someone else', () => {
  assert.equal(nextUnreadChatCount({ currentUnread: 0, isChatOpen: false, isFromSelf: false }), 1);
  assert.equal(nextUnreadChatCount({ currentUnread: 2, isChatOpen: false, isFromSelf: false }), 3);
  assert.equal(nextUnreadChatCount({ currentUnread: 2, isChatOpen: false, isFromSelf: true }), 2);
  assert.equal(nextUnreadChatCount({ currentUnread: 5, isChatOpen: true, isFromSelf: false }), 0);
});

test('PROFILE_PRESETS and getProfileForRole map Instructor to Lead Instructor and Student to Seminar Student', () => {
  assert.equal(PROFILE_PRESETS.Instructor.name, 'Lead Instructor');
  assert.equal(PROFILE_PRESETS.Student.name, 'Seminar Student');
  assert.deepEqual(getProfileForRole('Instructor'), { name: 'Lead Instructor', role: 'Instructor' });
  assert.deepEqual(getProfileForRole('Student'), { name: 'Seminar Student', role: 'Student' });
  assert.equal(getInitials('Lead Instructor'), 'LI');
  assert.equal(getInitials('Seminar Student'), 'SS');
});

test('validateAdminPasscode enforces minimum length and matching confirmation', () => {
  assert.equal(validateAdminPasscode('short').valid, false);
  assert.equal(validateAdminPasscode('validpass123', 'mismatch').valid, false);
  assert.equal(validateAdminPasscode('validpass123', 'validpass123').valid, true);
  assert.equal(validateAdminPasscode('validpass123').valid, true);
});

test('validateManagedUserForm validates student, teacher, and admin account inputs', () => {
  const bad = validateManagedUserForm({
    name: 'A',
    username: 'bad name!',
    role: 'superhero',
    passcode: '123',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name);
  assert.ok(bad.errors.username);
  assert.ok(bad.errors.role);
  assert.ok(bad.errors.passcode);

  const goodTeacher = validateManagedUserForm({
    name: 'Maria Santos',
    username: 'Maria.Santos',
    role: 'teacher',
    passcode: 'TeacherPass2026',
  });
  assert.equal(goodTeacher.valid, true);
  assert.equal(goodTeacher.normalizedUsername, 'maria.santos');

  const editNoPass = validateManagedUserForm({
    name: 'Maria Santos',
    username: 'maria.santos',
    role: 'admin',
    passcode: '',
    isEdit: true,
  });
  assert.equal(editNoPass.valid, true);
});

test('canActorSwitchOwnerProfiles restricts profile switching strictly to the verified owner', () => {
  assert.equal(canActorSwitchOwnerProfiles(null), false);
  assert.equal(canActorSwitchOwnerProfiles({ authenticated: false, canSwitchOwnerProfiles: true }), false);
  assert.equal(canActorSwitchOwnerProfiles({ authenticated: true, canSwitchOwnerProfiles: false }), false);
  assert.equal(canActorSwitchOwnerProfiles({ authenticated: true, canSwitchOwnerProfiles: true }), true);
});

test('isSystemScreenShareBlock distinguishes system/iframe denials from intentional user cancellation', () => {
  assert.equal(
    isSystemScreenShareBlock({
      errorName: 'NotAllowedError',
      errorMessage: 'Permission denied by system',
      elapsedMs: 1200,
    }),
    true
  );
  assert.equal(
    isSystemScreenShareBlock({
      errorName: 'NotAllowedError',
      errorMessage: 'Permission denied',
      elapsedMs: 30,
    }),
    true
  );
  assert.equal(
    isSystemScreenShareBlock({
      errorName: 'NotAllowedError',
      errorMessage: 'Permission denied',
      elapsedMs: 1800,
      featureAllowed: false,
    }),
    true
  );
  assert.equal(
    isSystemScreenShareBlock({
      errorName: 'NotAllowedError',
      errorMessage: 'Permission dismissed by user',
      elapsedMs: 2400,
      featureAllowed: true,
    }),
    false
  );
});

test('sanitizeAvatarUrl allows safe image data URLs and local asset paths while blocking unsafe schemes', () => {
  assert.equal(
    sanitizeAvatarUrl('/src/assets/images/participant_maya_video_1795869542371.jpg'),
    '/src/assets/images/participant_maya_video_1795869542371.jpg'
  );
  assert.equal(
    sanitizeAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), undefined);
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeAvatarUrl('https://evil.example/a.png'), undefined);
  assert.equal(sanitizeAvatarUrl('/src/assets/images/../../etc/passwd'), undefined);
  assert.equal(sanitizeAvatarUrl('   '), undefined);
});

test('validateProfileInput enforces display name bounds', () => {
  assert.equal(validateProfileInput({ name: 'A' }).valid, false);
  const ok = validateProfileInput({ name: '  Camille Reyes  ' });
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmedName, 'Camille Reyes');
});

test('filterContactsForMessaging searches by name, role, grade, and handled subject while excluding self', () => {
  const contacts = [
    {
      id: '1',
      name: 'Prof. Elena Vance',
      role: 'Teacher',
      grade: 'Faculty',
      currentHandled: 'Design',
    },
    {
      id: '2',
      name: 'Camille Reyes',
      username: 'camille.r',
      role: 'Student',
      grade: 'Grade 12',
      currentHandled: 'Computer Science',
    },
    {
      id: '3',
      name: 'Devon Miller',
      role: 'Student',
      grade: 'College Year 1',
      currentHandled: 'Mathematics',
    },
  ];

  assert.equal(filterContactsForMessaging(contacts, '', 'Camille Reyes').length, 2);
  assert.equal(filterContactsForMessaging(contacts, 'elena', 'Camille Reyes').length, 1);
  assert.equal(filterContactsForMessaging(contacts, 'math', 'Camille Reyes')[0].name, 'Devon Miller');
  assert.equal(filterContactsForMessaging(contacts, 'camille', '').length, 1);
});

test('getConversationMessages returns deduplicated two-way thread messages', () => {
  const messages = [
    { id: '1', senderName: 'Camille', recipientName: 'Elena', text: 'Hi' },
    { id: '1', senderName: 'Camille', recipientName: 'Elena', text: 'Hi' },
    { id: '2', senderName: 'Elena', recipientName: 'Camille', text: 'Hello!' },
    { id: '3', senderName: 'Devon', recipientName: 'Elena', text: 'Other thread' },
  ];

  const thread = getConversationMessages(messages, 'camille', 'ELENA');
  assert.deepEqual(
    thread.map((m) => m.id),
    ['1', '2']
  );
});

test('normalizeRegistrationOptions trims, deduplicates case-insensitively, and caps length', () => {
  const normalized = normalizeRegistrationOptions([
    '  Grade 9 ',
    'grade 9',
    '',
    '   ',
    'Grade 10',
    null,
    12,
  ]);
  assert.deepEqual(normalized, ['Grade 9', 'Grade 10', '12']);
});

test('addRegistrationOption validates empty or duplicate entries and appends valid values', () => {
  const base = ['Grade 9', 'Grade 10'];
  assert.equal(addRegistrationOption(base, '   ').valid, false);
  assert.equal(addRegistrationOption(base, 'grade 9').valid, false);

  const added = addRegistrationOption(base, '  Grade 8  ');
  assert.equal(added.valid, true);
  assert.deepEqual(added.options, ['Grade 9', 'Grade 10', 'Grade 8']);
});

test('renameRegistrationOption updates option in place and prevents duplicates or empty values', () => {
  const base = ['Grade 9', 'Grade 10', 'Grade 11'];
  assert.equal(renameRegistrationOption(base, 'Grade 10', '   ').valid, false);
  assert.equal(renameRegistrationOption(base, 'Grade 10', 'grade 9').valid, false);
  assert.equal(renameRegistrationOption(base, 'Missing', 'Grade 12').valid, false);

  const renamed = renameRegistrationOption(base, 'Grade 10', '  Grade 10 Honors  ');
  assert.equal(renamed.valid, true);
  assert.equal(renamed.renamedTo, 'Grade 10 Honors');
  assert.deepEqual(renamed.options, ['Grade 9', 'Grade 10 Honors', 'Grade 11']);

  // Allowing case-only edit of the same item
  const caseUpdated = renameRegistrationOption(base, 'Grade 10', 'GRADE 10');
  assert.equal(caseUpdated.valid, true);
  assert.deepEqual(caseUpdated.options, ['Grade 9', 'GRADE 10', 'Grade 11']);
});

test('removeRegistrationOption enforces at least one option remaining', () => {
  const single = ['Grade 9'];
  assert.equal(removeRegistrationOption(single, 'Grade 9').valid, false);

  const two = ['Grade 9', 'Grade 10'];
  const removed = removeRegistrationOption(two, 'Grade 9');
  assert.equal(removed.valid, true);
  assert.deepEqual(removed.options, ['Grade 10']);
});

test('parseApiJsonPayload handles JSON, HTML 404, 413, and error responses cleanly without throwing', () => {
  const html404 = parseApiJsonPayload({
    ok: false,
    status: 404,
    rawText: '<!doctype html><html><body>Not Found</body></html>',
    fallbackError: 'Login failed',
  });
  assert.equal(html404.ok, false);
  assert.equal(html404.data, null);
  assert.match(html404.error ?? '', /404/);

  const tooLarge = parseApiJsonPayload({
    ok: false,
    status: 413,
    rawText: 'Request Entity Too Large',
    fallbackError: 'Upload failed',
  });
  assert.equal(tooLarge.ok, false);
  assert.match(tooLarge.error ?? '', /too large/i);

  const serverJsonErr = parseApiJsonPayload({
    ok: false,
    status: 401,
    rawText: JSON.stringify({ error: 'Unauthorized: invalid admin passcode.' }),
    fallbackError: 'Login failed',
  });
  assert.equal(serverJsonErr.error, 'Unauthorized: invalid admin passcode.');

  const okJson = parseApiJsonPayload<{ token: string }>({
    ok: true,
    status: 200,
    rawText: JSON.stringify({ token: 'abc.def' }),
    fallbackError: 'Login failed',
  });
  assert.equal(okJson.ok, true);
  assert.equal(okJson.data?.token, 'abc.def');
});

