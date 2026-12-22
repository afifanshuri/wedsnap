'use client';

import { useRef } from 'react';

export type ExperienceMode = 'polaroid' | 'photobooth' | 'video' | 'vinyl';

export const EXPERIENCE_MODES: readonly ExperienceMode[] = [
  'polaroid',
  'photobooth',
  'video',
  'vinyl',
] as const;

export function isExperienceMode(value: string | null): value is ExperienceMode {
  return (
    value === 'polaroid' ||
    value === 'photobooth' ||
    value === 'video' ||
    value === 'vinyl'
  );
}

interface ExperienceModeMeta {
  key: ExperienceMode;
  switcherLabel: string;
  shortLabel: string;
}

const EXPERIENCE_MODE_LIST: readonly ExperienceModeMeta[] = [
  {
    key: 'polaroid',
    switcherLabel: 'Polaroid Album',
    shortLabel: 'Polaroid',
  },
  {
    key: 'photobooth',
    switcherLabel: 'Photobooth Wall',
    shortLabel: 'Booth',
  },
  {
    key: 'video',
    switcherLabel: 'Cassette Rack',
    shortLabel: 'Tapes',
  },
  {
    key: 'vinyl',
    switcherLabel: 'Vinyl Rack',
    shortLabel: 'Vinyl',
  },
];

const MODE_ICON_SRC: Record<ExperienceMode, string> = {
  polaroid: '/icons/polaroid-emoji.png',
  photobooth: '/icons/photobooth-emoji.png',
  video: '/icons/video-emoji.png',
  vinyl: '/icons/vinyl-emoji.png',
};

function ModeIcon({ mode, className }: { mode: ExperienceMode; className?: string }) {
  return (
    <img
      src={MODE_ICON_SRC[mode]}
      alt=""
      aria-hidden="true"
      width={48}
      height={48}
      loading="eager"
      decoding="async"
      className={className}
    />
  );
}

export interface ExperienceModeSwitcherProps {
  activeMode: ExperienceMode;
  onSelectMode: (mode: ExperienceMode) => void;
  counts?: Partial<Record<ExperienceMode, number>>;
}

export function ExperienceModeSwitcher({
  activeMode,
  onSelectMode,
}: ExperienceModeSwitcherProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % EXPERIENCE_MODE_LIST.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex =
        (index - 1 + EXPERIENCE_MODE_LIST.length) % EXPERIENCE_MODE_LIST.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = EXPERIENCE_MODE_LIST.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextMode = EXPERIENCE_MODE_LIST[nextIndex].key;
      onSelectMode(nextMode);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="sticky top-0 z-20 -mx-4 border-y border-[#e9e2d8]/90 bg-[#faf8f5]/92 px-3 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 sm:py-2.5">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-2.5">
        <div
          role="tablist"
          aria-label="Wedding keepsake modes"
          className="mx-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-2xl border border-[#dfd5c8] bg-[#efe8de]/70 p-1 sm:max-w-2xl"
        >
          {EXPERIENCE_MODE_LIST.map((item, index) => {
            const isActive = item.key === activeMode;

            return (
              <button
                key={item.key}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`mode-tab-${item.key}`}
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectMode(item.key)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className={[
                  'relative inline-flex min-h-[68px] min-w-0 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:min-h-[80px] sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs md:text-sm',
                  isActive
                    ? 'border-[#1f1c1a] bg-[#1f1c1a] text-[#faf8f5] shadow-xs'
                    : 'border-transparent text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <ModeIcon mode={item.key} className="h-10 w-10 shrink-0 object-contain sm:h-12 sm:w-12" />
                <span className="truncate sm:hidden">{item.shortLabel}</span>
                <span className="hidden truncate sm:inline">{item.switcherLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
