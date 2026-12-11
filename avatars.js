// 6 unique, distinct illustrated SVG character portraits for players at the table
(function (global) {
  const CHARACTERS = [
    {
      id: 'boss',
      title: 'Дон в шляпе',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg0" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3b2614"/><stop offset="100%" stop-color="#1a1008"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg0)"/>
        <path d="M14 80 C16 58 64 58 66 80 Z" fill="#1f2937"/>
        <path d="M34 62 L40 73 L46 62 Z" fill="#f8fafc"/>
        <path d="M35 66 L40 69 L45 66 L45 71 L40 68 L35 71 Z" fill="#dc2626"/>
        <ellipse cx="40" cy="41" rx="15" ry="17" fill="#f1c29b"/>
        <path d="M25 36 Q40 28 55 36 L55 32 Q40 22 25 32 Z" fill="#27272a"/>
        <ellipse cx="40" cy="26" rx="24" ry="5" fill="#18181b"/>
        <path d="M23 26 L27 12 Q40 8 53 12 L57 26 Z" fill="#27272a"/>
        <rect x="26" y="21" width="28" height="4" fill="#eab308"/>
        <circle cx="34" cy="40" r="2.2" fill="#18181b"/><circle cx="46" cy="40" r="2.2" fill="#18181b"/>
        <path d="M31 35 L37 36 M43 36 L49 35" stroke="#27272a" stroke-width="2" stroke-linecap="round"/>
        <path d="M32 48 Q40 44 48 48 Q40 52 32 48 Z" fill="#27272a"/>
        <path d="M36 52 Q40 54 44 52" stroke="#7c2d12" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: 'biker',
      title: 'Крутой в очках',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7f1d1d"/><stop offset="100%" stop-color="#1c0a0a"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg1)"/>
        <path d="M12 80 C15 57 65 57 68 80 Z" fill="#18181b"/>
        <path d="M32 60 L40 72 L48 60" stroke="#ef4444" stroke-width="2.5" fill="none"/>
        <ellipse cx="40" cy="41" rx="15" ry="17" fill="#e6b08a"/>
        <path d="M24 38 C23 20 35 13 44 16 C52 14 58 22 56 38 C53 28 45 24 34 26 C29 27 26 32 24 38 Z" fill="#18181b"/>
        <rect x="26" y="35" width="12" height="8" rx="3" fill="#09090b" stroke="#f59e0b" stroke-width="1.5"/>
        <rect x="42" y="35" width="12" height="8" rx="3" fill="#09090b" stroke="#f59e0b" stroke-width="1.5"/>
        <line x1="38" y1="39" x2="42" y2="39" stroke="#f59e0b" stroke-width="1.8"/>
        <path d="M34 50 Q40 54 47 49" stroke="#7c2d12" stroke-width="2" fill="none" stroke-linecap="round"/>
        <path d="M28 48 Q40 60 52 48 Q48 58 40 59 Q32 58 28 48 Z" fill="#27272a" opacity="0.85"/>
      </svg>`,
    },
    {
      id: 'queen',
      title: 'Королева карт',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#065f46"/><stop offset="100%" stop-color="#042f2e"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg2)"/>
        <path d="M20 40 C16 62 18 76 24 80 L56 80 C62 76 64 62 60 40 Z" fill="#92400e"/>
        <path d="M16 80 C20 60 60 60 64 80 Z" fill="#047857"/>
        <ellipse cx="40" cy="41" rx="14" ry="16" fill="#fbd3b6"/>
        <path d="M24 36 C25 18 55 18 56 36 C50 26 30 26 24 36 Z" fill="#b45309"/>
        <path d="M27 24 L32 13 L40 20 L48 13 L53 24 Z" fill="#facc15" stroke="#ca8a04" stroke-width="1"/>
        <circle cx="40" cy="18" r="2" fill="#ef4444"/>
        <circle cx="34" cy="40" r="2.2" fill="#1e293b"/><circle cx="46" cy="40" r="2.2" fill="#1e293b"/>
        <path d="M35 49 Q40 53 45 49" stroke="#e11d48" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <circle cx="29" cy="45" r="2.5" fill="#fb7185" opacity="0.45"/><circle cx="51" cy="45" r="2.5" fill="#fb7185" opacity="0.45"/>
      </svg>`,
    },
    {
      id: 'street',
      title: 'Игрок в кепке',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg3)"/>
        <path d="M13 80 C16 58 64 58 67 80 Z" fill="#2563eb"/>
        <path d="M30 62 Q40 72 50 62" stroke="#93c5fd" stroke-width="2.5" fill="none"/>
        <ellipse cx="40" cy="42" rx="14.5" ry="16" fill="#f2c49e"/>
        <rect x="22" y="34" width="5" height="14" rx="2.5" fill="#facc15"/>
        <rect x="53" y="34" width="5" height="14" rx="2.5" fill="#facc15"/>
        <path d="M24 31 C25 16 55 16 56 31 Z" fill="#ef4444"/>
        <path d="M24 30 L64 28 Q62 34 54 33 L24 32 Z" fill="#b91c1c"/>
        <circle cx="34" cy="41" r="2.2" fill="#18181b"/><circle cx="46" cy="41" r="2.2" fill="#18181b"/>
        <path d="M34 49 Q40 54 46 49" stroke="#7c2d12" stroke-width="2" fill="none" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: 'cyber',
      title: 'Неон-девушка',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg4" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#581c87"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg4)"/>
        <path d="M18 36 C15 62 20 75 24 80 L56 80 C60 75 65 62 62 36 Z" fill="#ec4899"/>
        <path d="M16 80 C20 60 60 60 64 80 Z" fill="#1e1b4b"/>
        <path d="M28 63 L40 72 L52 63" stroke="#22d3ee" stroke-width="2.5" fill="none"/>
        <ellipse cx="40" cy="41" rx="14" ry="15.5" fill="#fde2cc"/>
        <path d="M23 36 C25 15 55 15 57 36 C50 24 30 24 23 36 Z" fill="#f472b6"/>
        <rect x="27" y="35" width="26" height="8" rx="4" fill="#06b6d4" opacity="0.88" stroke="#e0f2fe" stroke-width="1.2"/>
        <path d="M36 49 Q40 52 44 49" stroke="#db2777" stroke-width="2" fill="none" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: 'wizard',
      title: 'Маг колоды',
      svg: `<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="bg5" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#134e4a"/><stop offset="100%" stop-color="#091310"/></linearGradient></defs>
        <rect width="80" height="80" fill="url(#bg5)"/>
        <path d="M14 80 C18 58 62 58 66 80 Z" fill="#4c1d95"/>
        <ellipse cx="40" cy="43" rx="14" ry="15.5" fill="#f0c8a8"/>
        <path d="M29 48 Q40 68 51 48 Q46 60 40 62 Q34 60 29 48 Z" fill="#e2e8f0"/>
        <ellipse cx="40" cy="29" rx="23" ry="5" fill="#312e81"/>
        <path d="M25 29 L40 6 L55 29 Z" fill="#4338ca"/>
        <circle cx="40" cy="19" r="2.6" fill="#fde047"/>
        <circle cx="34" cy="41" r="2.2" fill="#06b6d4"/><circle cx="46" cy="41" r="2.2" fill="#06b6d4"/>
        <path d="M30 37 L37 38 M43 38 L50 37" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round"/>
      </svg>`,
    },
  ];

  function getAvatarSvg(seatIdx) {
    const idx = ((Number(seatIdx) || 0) % CHARACTERS.length + CHARACTERS.length) % CHARACTERS.length;
    return CHARACTERS[idx].svg;
  }

  global.BuraAvatars = {
    CHARACTERS,
    getAvatarSvg,
  };
})(typeof window !== 'undefined' ? window : globalThis);
