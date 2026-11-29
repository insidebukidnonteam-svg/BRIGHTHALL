import { CalendarPlus, X } from 'lucide-react';
import { useState } from 'react';
import type { ClassSession, ClassSubject, ScheduleFormInput } from '../types/classroom';
import { generateMeetingCode, validateScheduleForm } from '../utils/classroom';

interface ScheduleClassModalProps {
  onClose: () => void;
  onCreateClass: (session: ClassSession) => Promise<void> | void;
}

const SUBJECT_OPTIONS: Exclude<ClassSubject, 'All'>[] = [
  'Design',
  'Computer Science',
  'Mathematics',
  'Business',
];

export function ScheduleClassModal({ onClose, onCreateClass }: ScheduleClassModalProps) {
  const [form, setForm] = useState<ScheduleFormInput>({
    title: '',
    instructor: '',
    subject: 'Design',
    scheduleLabel: 'Today · 5:00 PM',
    durationMinutes: 60,
    description: '',
  });

  const [errors, setErrors] = useState<Partial<Record<keyof ScheduleFormInput, string>>>({});
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateScheduleForm(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const prefixMap: Record<Exclude<ClassSubject, 'All'>, string> = {
      Design: 'DES',
      'Computer Science': 'CSC',
      Mathematics: 'MTH',
      Business: 'BUS',
    };

    const newSession: ClassSession = {
      id: `class-${Date.now()}`,
      code: generateMeetingCode(prefixMap[form.subject]),
      title: form.title.trim(),
      instructor: form.instructor.trim(),
      subject: form.subject,
      scheduleLabel: form.scheduleLabel.trim(),
      durationMinutes: Number(form.durationMinutes),
      enrolledCount: 1,
      status: 'upcoming',
      description: form.description.trim(),
    };

    try {
      setSubmitError('');
      await onCreateClass(newSession);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to create class.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/80 p-4 backdrop-blur-md"
    >
      <div className="yellow-card relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl p-6 sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close schedule modal"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 pr-10">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#173BA8]">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            New Online Session
          </div>
          <h2 id="schedule-modal-title" className="mt-1 font-display text-2xl font-extrabold text-[#0B0F1A]">
            Schedule a Live Class
          </h2>
          <p className="mt-1 text-sm font-medium text-[#1E293B]">
            Create a BrightHall classroom link ready for students to join immediately.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="sched-title" className="block text-sm font-bold text-[#0B0F1A]">
              Class Title
            </label>
            <input
              id="sched-title"
              type="text"
              value={form.title}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, title: e.target.value }));
                setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="e.g. Interactive Data Visualization"
              className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
            {errors.title && (
              <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                {errors.title}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sched-instructor" className="block text-sm font-bold text-[#0B0F1A]">
                Instructor Name
              </label>
              <input
                id="sched-instructor"
                type="text"
                value={form.instructor}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, instructor: e.target.value }));
                  setErrors((prev) => ({ ...prev, instructor: undefined }));
                }}
                placeholder="e.g. Prof. Elena Vance"
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              {errors.instructor && (
                <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                  {errors.instructor}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="sched-subject" className="block text-sm font-bold text-[#0B0F1A]">
                Subject
              </label>
              <select
                id="sched-subject"
                value={form.subject}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, subject: e.target.value as Exclude<ClassSubject, 'All'> }))
                }
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sched-time" className="block text-sm font-bold text-[#0B0F1A]">
                Date &amp; Time
              </label>
              <input
                id="sched-time"
                type="text"
                value={form.scheduleLabel}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, scheduleLabel: e.target.value }));
                  setErrors((prev) => ({ ...prev, scheduleLabel: undefined }));
                }}
                placeholder="e.g. Tomorrow · 2:00 PM"
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              {errors.scheduleLabel && (
                <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                  {errors.scheduleLabel}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="sched-duration" className="block text-sm font-bold text-[#0B0F1A]">
                Duration (minutes)
              </label>
              <input
                id="sched-duration"
                type="number"
                min={15}
                max={240}
                value={form.durationMinutes}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, durationMinutes: Number(e.target.value) }));
                  setErrors((prev) => ({ ...prev, durationMinutes: undefined }));
                }}
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              {errors.durationMinutes && (
                <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                  {errors.durationMinutes}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="sched-desc" className="block text-sm font-bold text-[#0B0F1A]">
              Session Overview
            </label>
            <textarea
              id="sched-desc"
              rows={3}
              value={form.description}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, description: e.target.value }));
                setErrors((prev) => ({ ...prev, description: undefined }));
              }}
              placeholder="Briefly describe what students will cover in this class."
              className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
            {errors.description && (
              <p role="alert" className="mt-1 text-xs font-bold text-red-700">
                {errors.description}
              </p>
            )}
          </div>

          {submitError && (
            <p role="alert" className="text-xs font-bold text-red-700">
              {submitError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border-2 border-[#0B0F1A] bg-white px-6 py-2.5 text-sm font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-2.5 text-sm font-extrabold text-white shadow-md hover:bg-[#1E40AF] cursor-pointer"
            >
              Create Class Room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
