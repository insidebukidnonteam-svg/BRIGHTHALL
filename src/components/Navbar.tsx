import { Menu, X } from 'lucide-react';
import { useState } from 'react';

interface NavbarProps {
  onStartInstantClass: () => void;
  onOpenSchedule: () => void;
  onOpenAdmin: () => void;
  onOpenMessages?: () => void;
}

export function Navbar({ onStartInstantClass, onOpenSchedule, onOpenAdmin, onOpenMessages }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/15 bg-[#0E246E]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#top"
          className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded-md px-1"
        >
          BrightHall
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-blue-100">
          <a
            href="#classes"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#FFD426] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded px-1 py-1"
          >
            Classes
          </a>
          <a
            href="#tools"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#FFD426] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded px-1 py-1"
          >
            Classroom Tools
          </a>
          <button
            type="button"
            onClick={onOpenMessages}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#FFD426] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded px-1 py-1 cursor-pointer"
          >
            Messages & Calls
          </button>
          <button
            type="button"
            onClick={onOpenSchedule}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#FFD426] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded px-1 py-1 cursor-pointer"
          >
            Schedule
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="whitespace-nowrap shrink-0 font-bold text-[#FFD426] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD426] rounded px-1 py-1 cursor-pointer"
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: 1 primary pill action + mobile menu toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onStartInstantClass}
            className="pill-btn-gold hidden sm:inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Start Instant Class
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex md:hidden items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] p-2.5 text-[#0B0F1A] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-white/15 bg-[#0C1E5C] px-4 py-4 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-2">
            <a
              href="#classes"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-semibold text-white hover:bg-white/10"
            >
              Classes
            </a>
            <a
              href="#tools"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-semibold text-white hover:bg-white/10"
            >
              Classroom Tools
            </a>
            {onOpenMessages && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenMessages();
                }}
                className="rounded-xl px-3 py-2.5 text-left text-base font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                Messages &amp; Calls
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSchedule();
              }}
              className="rounded-xl px-3 py-2.5 text-left text-base font-semibold text-white hover:bg-white/10"
            >
              Schedule a Class
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAdmin();
              }}
              className="rounded-xl px-3 py-2.5 text-left text-base font-bold text-[#FFD426] hover:bg-white/10"
            >
              Admin Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onStartInstantClass();
              }}
              className="pill-btn-gold mt-2 inline-flex items-center justify-center rounded-full px-5 py-3 text-sm font-bold cursor-pointer"
            >
              Start Instant Class
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
