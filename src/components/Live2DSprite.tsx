import type { AvatarConfig, ExpressionState } from '../types/soul';

interface Live2DSpriteProps {
  name: string;
  config: AvatarConfig;
  speakingLevel?: number;
  className?: string;
}

const OUTFIT_HEX: Record<AvatarConfig['outfit'], string> = {
  knit: '#D9CDBF',
  blazer: '#2D323E',
  hoodie: '#313834',
  linen: '#6A7D65',
};

function getMouthPath(expr: ExpressionState, speakingLevel: number): string {
  const open = Math.min(12, Math.max(0, speakingLevel * 14));
  if (open > 1.8) {
    return `M 90 138 Q 100 ${142 + open} 110 138 Q 100 ${136 - open * 0.35} 90 138 Z`;
  }
  switch (expr) {
    case 'happy':
    case 'amused':
      return 'M 86 136 Q 100 147 114 136';
    case 'caring':
      return 'M 88 137 Q 100 144 112 137';
    case 'surprised':
      return 'M 94 138 A 6 7 0 1 0 106 138 A 6 7 0 1 0 94 138';
    case 'curious':
      return 'M 91 139 Q 101 137 110 135';
    case 'thoughtful':
      return 'M 90 139 Q 100 139 109 138';
    default:
      return 'M 89 137 Q 100 141 111 137';
  }
}

export function Live2DSprite({
  name,
  config,
  speakingLevel = 0,
  className = '',
}: Live2DSpriteProps) {
  const outfitColor = OUTFIT_HEX[config.outfit];
  const mouthD = getMouthPath(config.expression, speakingLevel);
  const browLift =
    config.expression === 'surprised' ? -5 : config.expression === 'curious' ? -3 : 0;

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      aria-label={`${name} animated expression sprite`}
    >
      <svg
        viewBox="0 0 200 240"
        className="h-full w-full select-none drop-shadow-xl"
        style={{
          animation: 'dollBreathe 4.2s ease-in-out infinite',
        }}
      >
        <style>{`
          @keyframes dollBreathe {
            0%, 100% { transform: translateY(0px) scale(1); }
            50% { transform: translateY(-2.5px) scale(1.012); }
          }
          @keyframes dollBlink {
            0%, 94%, 100% { transform: scaleY(1); }
            97% { transform: scaleY(0.08); }
          }
        `}</style>
        {/* Hair back layer */}
        <ellipse cx="100" cy="98" rx="54" ry="60" fill={config.hairColor} />
        {/* Shoulders & outfit */}
        <path
          d="M 30 236 C 32 184 62 164 100 164 C 138 164 168 184 170 236 Z"
          fill={outfitColor}
        />
        {/* Neck */}
        <rect x="87" y="142" width="26" height="32" rx="10" fill={config.skinTone} />
        {/* Ears */}
        <circle cx="53" cy="108" r="9" fill={config.skinTone} />
        <circle cx="147" cy="108" r="9" fill={config.skinTone} />
        {/* Face */}
        <ellipse cx="100" cy="104" rx="45" ry="51" fill={config.skinTone} />
        {/* Hair bangs */}
        <path
          d="M 53 96 C 55 54 145 54 147 96 C 134 74 114 78 100 72 C 84 78 68 74 53 96 Z"
          fill={config.hairColor}
        />
        {/* Brows */}
        <path
          d={`M 71 ${88 + browLift} Q 81 ${84 + browLift} 90 ${88 + browLift}`}
          stroke={config.hairColor}
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={`M 110 ${88 + browLift} Q 119 ${84 + browLift} 129 ${88 + browLift}`}
          stroke={config.hairColor}
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        {/* Eyes */}
        <g style={{ transformOrigin: '100px 104px', animation: 'dollBlink 4.8s infinite' }}>
          <ellipse cx="81" cy="104" rx="8.5" ry="7.5" fill="#FAF8F5" />
          <circle cx="81" cy="104" r="5" fill={config.eyeColor} />
          <circle cx="81" cy="104" r="2.5" fill="#151312" />
          <circle cx="83" cy="102" r="1.3" fill="#FFFFFF" />

          <ellipse cx="119" cy="104" rx="8.5" ry="7.5" fill="#FAF8F5" />
          <circle cx="119" cy="104" r="5" fill={config.eyeColor} />
          <circle cx="119" cy="104" r="2.5" fill="#151312" />
          <circle cx="121" cy="102" r="1.3" fill="#FFFFFF" />
        </g>
        {/* Nose */}
        <path d="M 99 112 Q 103 119 98 122" stroke="#00000024" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        {/* Mouth */}
        <path
          d={mouthD}
          stroke="#9E4E46"
          strokeWidth="3"
          strokeLinecap="round"
          fill={speakingLevel > 0.15 ? '#7E3530' : 'none'}
        />
        {/* Accessories */}
        {config.accessory === 'glasses' && (
          <g stroke="#24211F" strokeWidth="2.4" fill="none">
            <circle cx="81" cy="104" r="13" />
            <circle cx="119" cy="104" r="13" />
            <line x1="94" y1="104" x2="106" y2="104" />
          </g>
        )}
        {config.accessory === 'headphones' && (
          <g>
            <path d="M 48 102 C 48 44 152 44 152 102" stroke="#282422" strokeWidth="7" fill="none" />
            <rect x="40" y="92" width="14" height="30" rx="6" fill="#C65D47" />
            <rect x="146" y="92" width="14" height="30" rx="6" fill="#C65D47" />
          </g>
        )}
      </svg>
    </div>
  );
}
