// Card deck themes: Classic (CSS), Fantasy (sprite), Inferno (sprite), Cartoon (full 52-card illustrated SVG)
(function (global) {
  const SUIT_ROW = { hearts: 0, diamonds: 1, clubs: 2, spades: 3 };
  const RANK_COL = { '6': 0, '7': 1, '8': 2, '9': 3, '10': 4, J: 5, Q: 6, K: 7, A: 8 };
  const SUIT_SYM = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };

  const DECK_THEMES = {
    classic: { id: 'classic', name: 'Классика', type: 'css' },
    fantasy: {
      id: 'fantasy',
      name: '✨ Фэнтези',
      type: 'sprite',
      url: './assets/decks/fantasy.jpg',
      imgW: 1024, imgH: 576,
      startX: 68, stepX: 94.65, cardW: 87,
      startY: 36, stepY: 128, cardH: 121,
      backCol: 9, backRow: 3,
    },
    inferno: {
      id: 'inferno',
      name: '🔥 Инферно',
      type: 'sprite',
      url: './assets/decks/inferno.jpg',
      imgW: 1024, imgH: 576,
      startX: 33, stepX: 97.75, cardW: 88,
      startY: 30, stepY: 132.7, cardH: 124,
      backCol: 9, backRow: 3,
    },
    cartoon: { id: 'cartoon', name: '🎨 Мультяшная', type: 'cartoon' },
  };

  function spriteStyle(theme, col, row) {
    const x = theme.startX + col * theme.stepX;
    const y = theme.startY + row * theme.stepY;
    const sizeX = ((theme.imgW / theme.cardW) * 100).toFixed(3);
    const sizeY = ((theme.imgH / theme.cardH) * 100).toFixed(3);
    const posX = ((x / (theme.imgW - theme.cardW)) * 100).toFixed(3);
    const posY = ((y / (theme.imgH - theme.cardH)) * 100).toFixed(3);
    return {
      backgroundImage: `url("${theme.url}")`,
      backgroundSize: `${sizeX}% ${sizeY}%`,
      backgroundPosition: `${posX}% ${posY}%`,
      backgroundRepeat: 'no-repeat',
    };
  }

  function applyCardSprite(el, deckThemeId, card) {
    const theme = DECK_THEMES[deckThemeId];
    if (!theme || theme.type !== 'sprite') return false;
    const row = SUIT_ROW[card.suit];
    const col = RANK_COL[card.rank];
    if (row === undefined || col === undefined) return false;
    Object.assign(el.style, spriteStyle(theme, col, row));
    el.classList.add('sprite-card');
    if (deckThemeId === 'inferno') el.classList.add('inferno-card');
    return true;
  }

  function applyBackSprite(el, deckThemeId) {
    const theme = DECK_THEMES[deckThemeId];
    if (!theme) return false;
    if (theme.type === 'cartoon') {
      el.classList.add('cartoon-back');
      return true;
    }
    if (theme.type !== 'sprite') return false;
    Object.assign(el.style, spriteStyle(theme, theme.backCol, theme.backRow));
    el.classList.add('sprite-back');
    return true;
  }

  // Pip positions (x%, y%) for 2..10 matching the uploaded cartoon deck
  const PIP_LAYOUTS = {
    '2': [[50, 26], [50, 74]],
    '3': [[50, 24], [50, 50], [50, 76]],
    '4': [[34, 26], [66, 26], [34, 74], [66, 74]],
    '5': [[34, 26], [66, 26], [50, 50], [34, 74], [66, 74]],
    '6': [[34, 24], [66, 24], [34, 50], [66, 50], [34, 76], [66, 76]],
    '7': [[34, 24], [66, 24], [50, 38], [50, 52], [50, 66], [34, 78], [66, 78]],
    '8': [[34, 22], [66, 22], [34, 41], [66, 41], [34, 59], [66, 59], [34, 78], [66, 78]],
    '9': [[34, 22], [66, 22], [34, 40], [66, 40], [50, 50], [34, 60], [66, 60], [34, 78], [66, 78]],
    '10': [[34, 20], [66, 20], [50, 31], [34, 43], [66, 43], [34, 57], [66, 57], [50, 69], [34, 80], [66, 80]],
  };

  const COURT_COLORS = {
    hearts: { shirt: '#16a34a', hair: '#991b1b', hat: '#4ade80' },
    diamonds: { shirt: '#0284c7', hair: '#eab308', hat: '#38bdf8' },
    spades: { shirt: '#dc2626', hair: '#18181b', hat: '#f87171' },
    clubs: { shirt: '#ec4899', hair: '#78350f', hat: '#a855f7' },
  };

  function getCartoonCourtSvg(rank, suit) {
    const col = COURT_COLORS[suit] || COURT_COLORS.hearts;
    if (rank === 'K') {
      return `<svg class="cartoon-court-svg" viewBox="0 0 60 72" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 64 C13 47 47 47 48 64 Q30 70 12 64 Z" fill="${col.shirt}" stroke="#18181b" stroke-width="2"/>
        <path d="M26 55 L34 61 M34 55 L26 61" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/>
        <ellipse cx="29" cy="34" rx="13" ry="13" fill="#fde2d2" stroke="#18181b" stroke-width="1.8"/>
        <path d="M16 34 Q29 52 42 36 Q38 48 29 48 Q19 48 16 34 Z" fill="${col.hair}" stroke="#18181b" stroke-width="1.4"/>
        <path d="M15 24 L17 11 L23 18 L29 10 L35 18 L41 11 L43 24 Z" fill="#facc15" stroke="#18181b" stroke-width="1.8"/>
        <circle cx="24" cy="32" r="2" fill="#16a34a"/><circle cx="33" cy="32" r="2" fill="#16a34a"/>
        <path d="M24 39 Q29 41 34 39" stroke="#7f1d1d" stroke-width="1.8" fill="none"/>
      </svg>`;
    }
    if (rank === 'Q') {
      return `<svg class="cartoon-court-svg" viewBox="0 0 60 72" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 64 C15 48 45 48 46 64 Q30 69 14 64 Z" fill="${col.shirt}" stroke="#18181b" stroke-width="2"/>
        <path d="M24 49 L30 58 L36 49 Z" fill="#fde2d2"/>
        <path d="M15 30 C16 14 44 14 45 30 L50 42 Q42 44 38 38 Z" fill="${col.hair}" stroke="#18181b" stroke-width="1.8"/>
        <ellipse cx="28" cy="34" rx="12" ry="12.5" fill="#fde2d2" stroke="#18181b" stroke-width="1.8"/>
        <path d="M19 23 C20 14 39 14 42 26 Q30 22 19 23 Z" fill="${col.hair}" stroke="#18181b" stroke-width="1.4"/>
        <path d="M22 18 L24 8 L28 14 L32 8 L35 18 Z" fill="#facc15" stroke="#18181b" stroke-width="1.6"/>
        <circle cx="23" cy="33" r="2" fill="#16a34a"/><circle cx="31" cy="33" r="2" fill="#16a34a"/>
        <path d="M24 40 Q27 43 31 40" stroke="#e11d48" stroke-width="2" fill="none" stroke-linecap="round"/>
      </svg>`;
    }
    // Jack (J)
    return `<svg class="cartoon-court-svg" viewBox="0 0 60 72" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 64 C15 47 45 47 46 64 Q30 69 14 64 Z" fill="${col.shirt}" stroke="#18181b" stroke-width="2"/>
      <line x1="20" y1="50" x2="36" y2="66" stroke="#fde047" stroke-width="3"/>
      <ellipse cx="28" cy="34" rx="12.5" ry="12.5" fill="#fde2d2" stroke="#18181b" stroke-width="1.8"/>
      <path d="M16 28 C18 18 40 18 44 32 L40 34 C38 25 22 25 16 28 Z" fill="${col.hair}" stroke="#18181b" stroke-width="1.4"/>
      <ellipse cx="29" cy="18" rx="13" ry="5" fill="${col.hat}" stroke="#18181b" stroke-width="1.8"/>
      <circle cx="23" cy="33" r="1.8" fill="#16a34a"/><circle cx="31" cy="33" r="1.8" fill="#16a34a"/>
      <path d="M20 40 Q26 38 32 41" stroke="#78350f" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    </svg>`;
  }

  function renderCartoonCard(el, card, { selectedOrder = 0, showPoints = true } = {}) {
    el.classList.add('cartoon-card');
    const sym = SUIT_SYM[card.suit] || '';
    let centerHtml = '';

    if (card.rank === 'A') {
      centerHtml = `<div class="cartoon-ace-pip">${sym}</div>`;
    } else if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J') {
      centerHtml = getCartoonCourtSvg(card.rank, card.suit);
    } else if (PIP_LAYOUTS[card.rank]) {
      const pips = PIP_LAYOUTS[card.rank]
        .map(([x, y]) => `<span class="cartoon-pip" style="left:${x}%;top:${y}%;">${sym}</span>`)
        .join('');
      centerHtml = `<div class="cartoon-pips">${pips}</div>`;
    }

    el.innerHTML = `
      ${selectedOrder > 0 ? `<span class="card-order-badge">${selectedOrder}</span>` : ''}
      <div class="card-corner"><span class="card-rank">${card.rank}</span><span class="card-suit-sm">${sym}</span></div>
      ${centerHtml}
      <div class="card-corner bottom"><span class="card-rank">${card.rank}</span><span class="card-suit-sm">${sym}</span></div>
      ${showPoints && card.points > 0 ? `<span class="card-pts-tag">+${card.points}</span>` : ''}
    `;
  }

  global.BuraDecks = {
    DECK_THEMES,
    applyCardSprite,
    applyBackSprite,
    renderCartoonCard,
  };
})(typeof window !== 'undefined' ? window : globalThis);
