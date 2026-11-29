import type { ClassPoll, ClassSession } from '../types/classroom';

export const HERO_STUDIO_IMAGE = '/src/assets/images/hero_online_lecture_1795869543402.jpg';
export const INSTRUCTOR_STAGE_IMAGE = '/src/assets/images/instructor_stage_lead_1795869542274.jpg';

export const DEFAULT_AVATARS = [
  { id: 'av-instructor', label: 'Lead Instructor', url: '/src/assets/images/instructor_stage_lead_1795869542274.jpg' },
  { id: 'av-maya', label: 'Maya (Student)', url: '/src/assets/images/participant_maya_video_1795869542371.jpg' },
  { id: 'av-devon', label: 'Devon (Student)', url: '/src/assets/images/participant_devon_video_1795869542097.jpg' },
  { id: 'av-priya', label: 'Priya (Student)', url: '/src/assets/images/participant_priya_video_1795869542583.jpg' },
  { id: 'av-lucas', label: 'Lucas (Student)', url: '/src/assets/images/participant_lucas_video_1795869543522.jpg' },
];

export const INITIAL_CLASSES: ClassSession[] = [
  {
    id: 'class-des-301',
    code: 'DES-301-9A',
    title: 'Visual Systems & Editorial Design',
    instructor: 'Prof. Elena Vance',
    subject: 'Design',
    scheduleLabel: 'Live Now',
    durationMinutes: 60,
    enrolledCount: 28,
    status: 'live',
    description: 'Live critique of responsive grid systems, typographic contrast, and layout rhythm.',
  },
  {
    id: 'class-cs-204',
    code: 'CSC-204-2B',
    title: 'Distributed Systems Architecture',
    instructor: 'Dr. Marcus Chen',
    subject: 'Computer Science',
    scheduleLabel: 'Live Now',
    durationMinutes: 75,
    enrolledCount: 42,
    status: 'live',
    description: 'Consensus protocols, fault tolerance, and interactive sequence tracing on the whiteboard.',
  },
  {
    id: 'class-mth-118',
    code: 'MTH-118-4C',
    title: 'Applied Linear Algebra Lab',
    instructor: 'Dr. Nadia Patel',
    subject: 'Mathematics',
    scheduleLabel: 'Today · 2:30 PM',
    durationMinutes: 50,
    enrolledCount: 31,
    status: 'upcoming',
    description: 'Matrix transformations, eigenvalues, and geometric intuition with live problem sets.',
  },
  {
    id: 'class-bus-410',
    code: 'BUS-410-7D',
    title: 'Product Strategy & Venture Studio',
    instructor: 'Prof. Julian Brooks',
    subject: 'Business',
    scheduleLabel: 'Today · 4:15 PM',
    durationMinutes: 60,
    enrolledCount: 24,
    status: 'upcoming',
    description: 'Case study workshop on pricing architecture, retention metrics, and founder pitches.',
  },
  {
    id: 'class-des-215',
    code: 'DES-215-1F',
    title: 'Motion & Interaction Craft',
    instructor: 'Prof. Elena Vance',
    subject: 'Design',
    scheduleLabel: 'Tomorrow · 10:00 AM',
    durationMinutes: 60,
    enrolledCount: 19,
    status: 'upcoming',
    description: 'Spring physics, micro-interaction timing curves, and accessible motion patterns.',
  },
  {
    id: 'class-cs-350',
    code: 'CSC-350-8K',
    title: 'Human-Centered AI Interfaces',
    instructor: 'Dr. Marcus Chen',
    subject: 'Computer Science',
    scheduleLabel: 'Tomorrow · 1:00 PM',
    durationMinutes: 90,
    enrolledCount: 37,
    status: 'upcoming',
    description: 'Designing transparent feedback loops, evaluation rubrics, and collaborative workspaces.',
  },
];

export const EMPTY_POLL: ClassPoll = {
  id: 'poll-initial',
  question: 'Which topic should we focus on next?',
  options: [
    { id: 'opt-1', label: 'Core Concepts Walkthrough', votes: 0 },
    { id: 'opt-2', label: 'Live Q&A & Examples', votes: 0 },
  ],
  votedOptionId: null,
};
