import { Camera, Check, Edit3, MessageSquare, Phone, Plus, Search, Send, UserPlus, Video, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DirectMessage, ParticipantRole, UserContact } from '../types/classroom';
import {
  filterContactsForMessaging,
  getConversationMessages,
  validateProfileInput,
} from '../utils/classroom';
import { readAndResizeAvatarFile } from '../utils/imageUpload';
import { ProfileAvatar } from './ProfileAvatar';

interface MessagesCallsModalProps {
  userName: string;
  userRole: ParticipantRole;
  userAvatarUrl?: string;
  contacts: UserContact[];
  directMessages: DirectMessage[];
  initialSelectedContactName?: string | null;
  callNotice?: string | null;
  onClearCallNotice?: () => void;
  onUpdateMyProfile: (profile: { name: string; avatarUrl?: string }) => Promise<void>;
  onAddContact: (contact: {
    name: string;
    role: 'Student' | 'Teacher';
    grade?: string;
    currentHandled?: string;
  }) => Promise<UserContact | null>;
  onSendMessage: (recipient: UserContact, text: string) => Promise<void>;
  onStartCall: (recipient: UserContact, type: 'audio' | 'video') => void;
  onClose: () => void;
}

export function MessagesCallsModal({
  userName,
  userRole,
  userAvatarUrl,
  contacts,
  directMessages,
  initialSelectedContactName,
  callNotice,
  onClearCallNotice,
  onUpdateMyProfile,
  onAddContact,
  onSendMessage,
  onStartCall,
  onClose,
}: MessagesCallsModalProps) {
  const [contactSearch, setContactSearch] = useState('');
  const [selectedName, setSelectedName] = useState<string>(initialSelectedContactName ?? '');
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);

  // Inline user name & profile picture editor for ALL users
  const [editingMyProfile, setEditingMyProfile] = useState(false);
  const [draftName, setDraftName] = useState(userName);
  const [draftAvatar, setDraftAvatar] = useState<string | undefined>(userAvatarUrl);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Quick "Add person to message" form
  const [addingPerson, setAddingPerson] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonRole, setNewPersonRole] = useState<'Student' | 'Teacher'>('Student');
  const [addPersonError, setAddPersonError] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftName(userName);
    setDraftAvatar(userAvatarUrl);
  }, [userName, userAvatarUrl]);

  useEffect(() => {
    if (initialSelectedContactName) {
      setSelectedName(initialSelectedContactName);
    }
  }, [initialSelectedContactName]);

  const filteredContacts = useMemo(
    () => filterContactsForMessaging(contacts, contactSearch, userName),
    [contacts, contactSearch, userName]
  );

  const activeContact = useMemo(() => {
    if (selectedName) {
      const found = contacts.find(
        (c) => c.name.toLowerCase() === selectedName.trim().toLowerCase()
      );
      if (found) return found;
    }
    return filteredContacts[0] ?? null;
  }, [contacts, filteredContacts, selectedName]);

  const conversation = useMemo(() => {
    if (!activeContact) return [];
    return getConversationMessages(directMessages, userName, activeContact.name);
  }, [directMessages, userName, activeContact]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.length, activeContact?.name]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileInput({ name: draftName });
    if (!check.valid) {
      setProfileError(check.error ?? 'Enter at least 2 characters.');
      return;
    }
    setProfileBusy(true);
    setProfileError('');
    try {
      await onUpdateMyProfile({ name: check.trimmedName, avatarUrl: draftAvatar });
      setEditingMyProfile(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError('');
    try {
      const resized = await readAndResizeAvatarFile(file);
      setDraftAvatar(resized);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to process photo.');
    }
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileInput({ name: newPersonName });
    if (!check.valid) {
      setAddPersonError(check.error ?? 'Enter at least 2 characters.');
      return;
    }
    setAddPersonError('');
    const created = await onAddContact({
      name: check.trimmedName,
      role: newPersonRole,
    });
    if (created) {
      setSelectedName(created.name);
      setNewPersonName('');
      setAddingPerson(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || sending) return;
    const text = messageInput.trim();
    if (!text) return;
    setSending(true);
    try {
      await onSendMessage(activeContact, text);
      setMessageInput('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="messages-modal-title"
      data-testid="messages-calls-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/85 p-2 sm:p-4 backdrop-blur-md"
    >
      <div className="yellow-card relative flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl text-[#0B0F1A] shadow-2xl md:flex-row">
        {/* Left Sidebar: Your Profile + Contact Search + People List */}
        <div className="flex w-full flex-col border-b border-[#0B0F1A]/20 bg-slate-50 p-4 md:w-84 md:border-r md:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <h3 id="messages-modal-title" className="font-display text-lg font-extrabold text-[#0B0F1A]">
              Messages &amp; Calls
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Messages and Calls"
              className="rounded-full border border-[#0B0F1A] bg-white p-1.5 text-[#0B0F1A] hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Your Name & Profile Picture Bar */}
          <div className="mt-3 rounded-2xl border-2 border-[#0B0F1A] bg-white p-3">
            {!editingMyProfile ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ProfileAvatar name={userName} avatarUrl={userAvatarUrl} size="md" online showStatusDot />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-[#0B0F1A]" data-testid="dm-my-name">
                      {userName}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600">
                      Your Display Profile
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="dm-edit-my-profile"
                  onClick={() => setEditingMyProfile(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-[11px] font-extrabold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer shrink-0"
                >
                  <Edit3 className="h-3 w-3" aria-hidden="true" />
                  Edit Name / Pic
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveMyProfile} className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <ProfileAvatar name={draftName || userName} avatarUrl={draftAvatar} size="md" />
                  <label
                    htmlFor="dm-avatar-upload"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#0B0F1A] bg-blue-50 px-3 py-1 text-[11px] font-extrabold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    {draftAvatar ? 'Change Photo' : 'Add Photo'}
                  </label>
                  <input
                    id="dm-avatar-upload"
                    data-testid="dm-avatar-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </div>
                <div>
                  <label htmlFor="dm-my-name-input" className="sr-only">
                    Your name
                  </label>
                  <input
                    id="dm-my-name-input"
                    data-testid="dm-my-name-input"
                    type="text"
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      if (profileError) setProfileError('');
                    }}
                    placeholder="Enter your name"
                    className="w-full rounded-xl border-2 border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-bold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
                {profileError && (
                  <p role="alert" className="text-[11px] font-bold text-red-700">
                    {profileError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={profileBusy}
                    data-testid="dm-save-my-profile"
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-[#0B0F1A] bg-[#1D4ED8] py-1.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMyProfile(false);
                      setDraftName(userName);
                      setDraftAvatar(userAvatarUrl);
                      setProfileError('');
                    }}
                    className="rounded-full border border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Search People + Add Person Button */}
          <div className="mt-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <label htmlFor="dm-contact-search" className="sr-only">
                Search people to message
              </label>
              <input
                id="dm-contact-search"
                data-testid="dm-contact-search"
                type="search"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search person by name..."
                className="w-full rounded-full border-2 border-[#0B0F1A] bg-white py-1.5 pr-3 pl-8 text-xs font-semibold text-[#0B0F1A] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <button
              type="button"
              data-testid="dm-toggle-add-person"
              onClick={() => setAddingPerson((p) => !p)}
              title="Add someone to message"
              aria-label="Add someone to message"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {addingPerson && (
            <form onSubmit={handleCreatePerson} className="mt-2.5 space-y-2 rounded-2xl border-2 border-[#0B0F1A] bg-white p-3">
              <p className="text-[11px] font-extrabold text-[#173BA8]">Add Person to Directory</p>
              <input
                type="text"
                data-testid="dm-add-person-name"
                value={newPersonName}
                onChange={(e) => {
                  setNewPersonName(e.target.value);
                  if (addPersonError) setAddPersonError('');
                }}
                placeholder="Person's full name"
                className="w-full rounded-xl border border-[#0B0F1A] px-3 py-1.5 text-xs font-semibold text-[#0B0F1A]"
              />
              <div className="flex items-center gap-2">
                <select
                  aria-label="Person role"
                  value={newPersonRole}
                  onChange={(e) => setNewPersonRole(e.target.value === 'Teacher' ? 'Teacher' : 'Student')}
                  className="rounded-xl border border-[#0B0F1A] bg-white px-2.5 py-1 text-xs font-bold text-[#0B0F1A]"
                >
                  <option value="Student">Student</option>
                  <option value="Teacher">Teacher</option>
                </select>
                <button
                  type="submit"
                  data-testid="dm-add-person-submit"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-[#0B0F1A] bg-[#1D4ED8] py-1 text-xs font-extrabold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add &amp; Chat
                </button>
              </div>
              {addPersonError && <p className="text-[11px] font-bold text-red-700">{addPersonError}</p>}
            </form>
          )}

          {/* Contacts List */}
          <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1 max-h-[36vh] md:max-h-none">
            {filteredContacts.length === 0 ? (
              <div className="rounded-2xl border border-[#0B0F1A]/20 bg-white p-4 text-center">
                <p className="text-xs font-bold text-[#0B0F1A]">No matching people found</p>
                <p className="mt-1 text-[11px] text-slate-600">
                  Try another search or add them with the + button above.
                </p>
              </div>
            ) : (
              filteredContacts.map((c) => {
                const isSelected = activeContact?.name.toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`dm-contact-${c.name}`}
                    onClick={() => {
                      setSelectedName(c.name);
                      onClearCallNotice?.();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#0B0F1A] bg-[#1D4ED8] text-white'
                        : 'border-[#0B0F1A]/20 bg-white text-[#0B0F1A] hover:bg-blue-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ProfileAvatar
                        name={c.name}
                        avatarUrl={c.avatarUrl}
                        size="md"
                        online={Boolean(c.online)}
                        showStatusDot
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs sm:text-sm font-bold">{c.name}</p>
                        <p className={`truncate text-[11px] ${isSelected ? 'text-blue-100' : 'text-slate-600'}`}>
                          {c.role} · {c.online ? 'Online' : 'Offline'} · {c.currentHandled}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Active Thread & Real-Time Call Actions */}
        <div className="flex flex-1 flex-col bg-white min-h-0">
          {activeContact ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0B0F1A]/15 bg-slate-100 px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <ProfileAvatar
                    name={activeContact.name}
                    avatarUrl={activeContact.avatarUrl}
                    size="md"
                    online={Boolean(activeContact.online)}
                    showStatusDot
                  />
                  <div className="min-w-0">
                    <h4 className="truncate font-display text-base font-extrabold text-[#0B0F1A]">
                      {activeContact.name}
                    </h4>
                    <p className="truncate text-xs font-medium text-slate-600">
                      {activeContact.role} · {activeContact.grade} · {activeContact.online ? 'Online now' : 'Offline'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="dm-start-audio-call"
                    onClick={() => onStartCall(activeContact, 'audio')}
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#0B0F1A] hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                  >
                    <Phone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    Audio Call
                  </button>
                  <button
                    type="button"
                    data-testid="dm-start-video-call"
                    onClick={() => onStartCall(activeContact, 'video')}
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    Video Call
                  </button>
                </div>
              </div>

              {callNotice && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 border-b border-[#0B0F1A]/15 bg-[#FFFBEB] px-5 py-2.5 text-xs font-bold text-[#92400E]"
                >
                  <span>{callNotice}</span>
                  <button
                    type="button"
                    onClick={() => onClearCallNotice?.()}
                    className="text-xs font-extrabold underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 bg-slate-50/60">
                {conversation.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center p-6">
                    <MessageSquare className="h-8 w-8 text-[#173BA8]" aria-hidden="true" />
                    <p className="mt-2 font-display text-base font-extrabold text-[#0B0F1A]">
                      Start a real conversation with {activeContact.name}
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-600">
                      Messages sent here as <span className="font-bold">{userName}</span> ({userRole === 'Instructor' ? 'Teacher' : 'Student'}) are saved on the server and delivered in real time.
                    </p>
                  </div>
                ) : (
                  conversation.map((m) => {
                    const isMe = m.senderName.trim().toLowerCase() === userName.trim().toLowerCase();
                    const avatar = isMe ? userAvatarUrl || m.senderAvatar : activeContact.avatarUrl || m.senderAvatar;
                    return (
                      <div
                        key={m.id}
                        data-testid={`dm-msg-${m.id}`}
                        className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isMe && <ProfileAvatar name={m.senderName} avatarUrl={avatar} size="sm" />}
                        <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-md rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium ${
                              isMe
                                ? 'bg-[#1D4ED8] text-white rounded-br-sm'
                                : 'bg-white border-2 border-[#0B0F1A]/15 text-[#0B0F1A] rounded-bl-sm'
                            }`}
                          >
                            {m.text}
                          </div>
                          <span className="mt-1 text-[10px] font-medium text-slate-500">
                            {m.senderName} · {m.timestamp}
                          </span>
                        </div>
                        {isMe && <ProfileAvatar name={userName} avatarUrl={avatar} size="sm" />}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Input */}
              <form onSubmit={handleSend} className="border-t border-[#0B0F1A]/15 bg-white p-4 flex items-center gap-3">
                <label htmlFor="dm-message-input" className="sr-only">
                  Write a message to {activeContact.name}
                </label>
                <input
                  id="dm-message-input"
                  data-testid="dm-message-input"
                  type="text"
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder={`Message ${activeContact.name} as ${userName}...`}
                  className="flex-1 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
                <button
                  type="submit"
                  disabled={sending || !messageInput.trim()}
                  data-testid="dm-send-btn"
                  aria-label="Send direct message"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="h-10 w-10 text-[#173BA8]" aria-hidden="true" />
              <p className="mt-3 font-display text-lg font-extrabold text-[#0B0F1A]">
                Select or add someone to message
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-600">
                Choose a person from the directory on the left or click the + button to start a new thread.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
