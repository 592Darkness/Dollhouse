import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface HelpTipProps {
  title: string;
  body: string;
  align?: 'left' | 'right';
}

export const HelpTip: React.FC<HelpTipProps> = ({ title, body, align = 'left' }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Explain ${title}`}
        aria-expanded={open}
        title={title}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#8E8E9E] hover:bg-white/10 hover:text-white transition-colors"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full z-50 mt-2 w-64 rounded-xl border border-[#2D2D38] bg-[#16161C] p-3 text-left text-xs text-[#E4E4EC] shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="font-semibold text-white">{title}</div>
          <p className="mt-1 leading-relaxed text-[#A7A7B6]">{body}</p>
        </div>
      )}
    </span>
  );
};
