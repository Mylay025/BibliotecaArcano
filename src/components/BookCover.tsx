import React, { useState } from 'react';
import { CoverMotif } from '../types/ebook';

interface BookCoverProps {
  title: string;
  subtitle: string;
  motif: CoverMotif;
  spineTone: 'obsidian' | 'burgundy' | 'charcoal' | 'oxblood';
  coverImage?: string;
  compact?: boolean;
}

const TONE_MAP: Record<BookCoverProps['spineTone'], { bg: string; accent: string }> = {
  obsidian: {
    bg: 'from-[#171512] via-[#101010] to-[#0b0a09]',
    accent: '#C69A43',
  },
  burgundy: {
    bg: 'from-[#54252C] via-[#34161b] to-[#140b0c]',
    accent: '#C69A43',
  },
  charcoal: {
    bg: 'from-[#1D1B18] via-[#12110f] to-[#0c0b0a]',
    accent: '#C69A43',
  },
  oxblood: {
    bg: 'from-[#3E1A20] via-[#221013] to-[#100b0c]',
    accent: '#C69A43',
  },
};

function MotifEmblem({ motif }: { motif: CoverMotif }) {
  const stroke = '#C69A43';

  switch (motif) {
    case 'caibalion':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="44" stroke={stroke} strokeWidth="1.2" opacity="0.85" />
          <circle cx="60" cy="60" r="36" stroke={stroke} strokeWidth="0.7" strokeDasharray="2 3" opacity="0.7" />
          <polygon points="60,22 93,78 27,78" stroke={stroke} strokeWidth="1.3" />
          <polygon points="60,98 93,42 27,42" stroke={stroke} strokeWidth="1.1" opacity="0.75" />
          <circle cx="60" cy="60" r="9" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="60" r="2.5" fill={stroke} />
        </svg>
      );
    case 'numero-xi':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="44" stroke={stroke} strokeWidth="1.1" opacity="0.7" />
          <rect x="30" y="30" width="60" height="60" stroke={stroke} strokeWidth="1" transform="rotate(45 60 60)" opacity="0.75" />
          <path d="M46 36V84M61 36V84M70 36L82 84M82 36L70 84" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="60" cy="16" r="2.5" fill={stroke} />
          <circle cx="60" cy="104" r="2.5" fill={stroke} />
        </svg>
      );
    case 'gnostico':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="42" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="60" r="28" stroke={stroke} strokeWidth="0.9" opacity="0.8" />
          <path d="M60 12V108M12 60H108" stroke={stroke} strokeWidth="0.8" opacity="0.55" />
          <path d="M36 60C36 46 47 38 60 38C73 38 84 46 84 60C84 74 73 82 60 82C47 82 36 74 36 60Z" stroke={stroke} strokeWidth="1.2" />
          <ellipse cx="60" cy="60" rx="14" ry="8" stroke={stroke} strokeWidth="1.3" />
          <circle cx="60" cy="60" r="3.5" fill={stroke} />
        </svg>
      );
    case 'cabala':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          {/* Tree of Life Sephiroth */}
          <path d="M60 18L34 36M60 18L86 36M34 36H86M34 36V66M86 36V66M60 18V98M34 36L60 52L86 36M34 66L60 52L86 66M34 66L60 82L86 66M34 66L60 98L86 66" stroke={stroke} strokeWidth="0.9" opacity="0.7" />
          {[
            [60, 18],
            [34, 36],
            [86, 36],
            [60, 52],
            [34, 66],
            [86, 66],
            [60, 82],
            [34, 84],
            [86, 84],
            [60, 100],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="4.5" fill="#101010" stroke={stroke} strokeWidth="1.3" />
          ))}
        </svg>
      );
    case 'alquimico':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="44" stroke={stroke} strokeWidth="1.3" />
          <rect x="33" y="33" width="54" height="54" stroke={stroke} strokeWidth="1" opacity="0.75" />
          <polygon points="60,22 93,82 27,82" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="62" r="15" stroke={stroke} strokeWidth="1.2" />
          <path d="M52 24C55 20 65 20 68 24" stroke={stroke} strokeWidth="1.1" />
          <circle cx="60" cy="62" r="3" fill={stroke} />
        </svg>
      );
    case 'livro-da-lei':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          {/* Unicursal hexagram + winged disk */}
          <circle cx="60" cy="60" r="44" stroke={stroke} strokeWidth="1.1" opacity="0.75" />
          <path d="M60 22L85 82L28 45H92L35 82L60 22Z" stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx="60" cy="58" r="7" fill="#101010" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="58" r="2" fill={stroke} />
        </svg>
      );
    case 'biblia-etiope':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="43" stroke={stroke} strokeWidth="1" opacity="0.65" />
          {/* Lalibela / Axumite ornate cross */}
          <path d="M54 20H66V54H100V66H66V100H54V66H20V54H54V20Z" stroke={stroke} strokeWidth="1.3" />
          <path d="M44 44L76 76M76 44L44 76" stroke={stroke} strokeWidth="1" opacity="0.75" />
          <circle cx="60" cy="60" r="9" fill="#101010" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="28" r="2" fill={stroke} />
          <circle cx="60" cy="92" r="2" fill={stroke} />
          <circle cx="28" cy="60" r="2" fill={stroke} />
          <circle cx="92" cy="60" r="2" fill={stroke} />
        </svg>
      );
    case 'exorcismo':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="43" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="60" r="35" stroke={stroke} strokeWidth="0.8" strokeDasharray="3 3" opacity="0.7" />
          <path d="M60 24V96M36 48H84" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M48 34L72 34M48 86L72 86" stroke={stroke} strokeWidth="1" opacity="0.7" />
          <circle cx="60" cy="48" r="6" fill="#101010" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'chave-salomao':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="45" stroke={stroke} strokeWidth="1.3" />
          <circle cx="60" cy="60" r="37" stroke={stroke} strokeWidth="0.9" />
          <polygon points="60,25 89,76 31,76" stroke={stroke} strokeWidth="1.2" />
          <polygon points="60,95 89,44 31,44" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="60" r="10" stroke={stroke} strokeWidth="1.1" />
          <circle cx="60" cy="19" r="2" fill={stroke} />
          <circle cx="60" cy="101" r="2" fill={stroke} />
          <circle cx="19" cy="60" r="2" fill={stroke} />
          <circle cx="101" cy="60" r="2" fill={stroke} />
        </svg>
      );
    case 'sigilos':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="43" stroke={stroke} strokeWidth="1" opacity="0.75" />
          {/* Intricate sigil matrix */}
          <path d="M60 22V98M38 38L82 82M82 38L38 82" stroke={stroke} strokeWidth="1.1" opacity="0.7" />
          <path d="M40 34L60 22L80 34L60 60L84 74L60 98L36 74L60 60" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="40" cy="34" r="3" fill={stroke} />
          <circle cx="84" cy="74" r="3" fill={stroke} />
          <circle cx="60" cy="60" r="4" fill="#101010" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
    case 'daemons':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="44" stroke={stroke} strokeWidth="1.2" />
          <polygon points="60,96 28,36 92,36" stroke={stroke} strokeWidth="1.3" />
          <circle cx="60" cy="56" r="14" stroke={stroke} strokeWidth="1.1" />
          <path d="M42 74L60 40L78 74M46 56H74" stroke={stroke} strokeWidth="1.1" opacity="0.85" />
          <circle cx="60" cy="20" r="2.2" fill={stroke} />
          <circle cx="25" cy="80" r="2.2" fill={stroke} />
          <circle cx="95" cy="80" r="2.2" fill={stroke} />
        </svg>
      );
    case 'magia-sangue':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="43" stroke={stroke} strokeWidth="1.2" />
          <circle cx="60" cy="60" r="35" stroke={stroke} strokeWidth="0.7" opacity="0.7" />
          {/* Chalice & Crescent */}
          <path d="M44 36H76L68 58C66 64 54 64 52 58L44 36Z" stroke={stroke} strokeWidth="1.4" />
          <path d="M60 63V88M48 88H72" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <path d="M60 22C63 27 65 30 65 32C65 35 62.8 37 60 37C57.2 37 55 35 55 32C55 30 57 27 60 22Z" stroke={stroke} strokeWidth="1.2" fill="#54252C" />
        </svg>
      );
    case 'goetia-72':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="45" stroke={stroke} strokeWidth="1.3" />
          <circle cx="60" cy="60" r="38" stroke={stroke} strokeWidth="0.8" strokeDasharray="3 2" opacity="0.75" />
          <polygon points="60,20 94,82 26,82" stroke={stroke} strokeWidth="1.3" />
          <circle cx="60" cy="60" r="16" stroke={stroke} strokeWidth="1.2" />
          <path d="M60 44L64 56L76 60L64 64L60 76L56 64L44 60L56 56Z" stroke={stroke} strokeWidth="1.1" />
          <circle cx="60" cy="20" r="2.2" fill={stroke} />
          <circle cx="94" cy="82" r="2.2" fill={stroke} />
          <circle cx="26" cy="82" r="2.2" fill={stroke} />
        </svg>
      );
    case 'magia-angelical':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" aria-hidden="true">
          <circle cx="60" cy="60" r="42" stroke={stroke} strokeWidth="1.1" opacity="0.7" />
          <circle cx="60" cy="60" r="22" stroke={stroke} strokeWidth="1.2" />
          <path d="M18 52C32 40 44 46 60 56C76 46 88 40 102 52C92 66 78 72 60 66C42 72 28 66 18 52Z" stroke={stroke} strokeWidth="1.3" />
          <polygon points="60,26 65,44 82,44 68,54 73,72 60,61 47,72 52,54 38,44 55,44" stroke={stroke} strokeWidth="1" opacity="0.85" />
          <circle cx="60" cy="20" r="2.4" fill={stroke} />
          <circle cx="60" cy="100" r="2.4" fill={stroke} />
        </svg>
      );
  }
}

export const BookCover: React.FC<BookCoverProps> = ({
  title,
  subtitle,
  motif,
  spineTone,
  coverImage,
  compact = false,
}) => {
  const [imgError, setImgError] = useState(false);
  const palette = TONE_MAP[spineTone];

  if (coverImage && !imgError) {
    return (
      <div className="relative w-full aspect-[3/4] overflow-hidden rounded-[4px] bg-[#101010] select-none shadow-[0_14px_30px_-10px_rgba(0,0,0,0.85)] border border-[#C69A43]/30">
        <img
          src={coverImage}
          alt={`Capa do e-book ${title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-[#C69A43]/20" />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full aspect-[3/4] overflow-hidden rounded-[4px] bg-gradient-to-br ${palette.bg} select-none shadow-[0_14px_30px_-10px_rgba(0,0,0,0.85)] border border-[#C69A43]/30`}
    >
      {/* Subtle leather / paper grain overlay */}
      <div
        className="absolute inset-0 opacity-20 mix-blend-overlay pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(circle at 30% 20%, rgba(231,221,201,0.22), transparent 55%), radial-gradient(circle at 80% 85%, rgba(198,154,67,0.18), transparent 45%)',
        }}
      />

      {/* Realistic book spine shading */}
      <div className="absolute inset-y-0 left-0 w-3 sm:w-4 bg-gradient-to-r from-black/80 via-black/35 to-transparent pointer-events-none" />
      <div className="absolute inset-y-0 left-2.5 sm:left-3.5 w-px bg-[#C69A43]/25 pointer-events-none" />

      {/* Outer and inner gold filigree frame */}
      <div className={`absolute ${compact ? 'inset-1.5' : 'inset-2.5 sm:inset-3'} border border-[#C69A43]/45 pointer-events-none`}>
        <div className="absolute inset-1 border border-[#C69A43]/20 pointer-events-none" />
        {/* Corner ornaments */}
        <span className="absolute -top-0.5 -left-0.5 w-2 h-2 border-t border-l border-[#C69A43]" />
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 border-t border-r border-[#C69A43]" />
        <span className="absolute -bottom-0.5 -left-0.5 w-2 h-2 border-b border-l border-[#C69A43]" />
        <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 border-b border-r border-[#C69A43]" />
      </div>

      {/* Content layout inside book cover */}
      <div
        className={`relative z-10 h-full flex flex-col items-center justify-between text-center ${
          compact ? 'px-3 py-3' : 'px-4 py-4 sm:px-5 sm:py-6'
        }`}
      >
        {/* Top archive mark */}
        <span
          className={`font-display tracking-[0.2em] uppercase text-[#C69A43]/85 ${
            compact ? 'text-[7px]' : 'text-[8px] sm:text-[9px]'
          }`}
        >
          Biblioteca Arcano
        </span>

        {/* Center engraved sacred geometry */}
        <div
          className={`flex items-center justify-center ${
            compact ? 'w-12 h-12 my-1' : 'w-20 h-20 sm:w-24 sm:h-24 my-1'
          }`}
        >
          <MotifEmblem motif={motif} />
        </div>

        {/* Bottom gold-embossed title & subtitle */}
        <div className="w-full space-y-1">
          <h3
            className={`font-display font-semibold text-[#E7DDC9] leading-tight text-balance drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
              compact
                ? 'text-[10px] line-clamp-2'
                : 'text-[11px] sm:text-sm md:text-[15px] line-clamp-3'
            }`}
          >
            {title}
          </h3>
          {!compact && (
            <p className="hidden sm:block text-[10px] text-[#C69A43]/85 leading-snug line-clamp-1">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
