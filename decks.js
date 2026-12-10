// Card deck themes: Classic (CSS), Fantasy (sprite sheet), Inferno (sprite sheet)
(function (global) {
  const SUIT_ROW = { hearts: 0, diamonds: 1, clubs: 2, spades: 3 };
  const RANK_COL = { '6': 0, '7': 1, '8': 2, '9': 3, '10': 4, J: 5, Q: 6, K: 7, A: 8 };

  const DECK_THEMES = {
    classic: {
      id: 'classic',
      name: 'Классическая',
      type: 'css',
    },
    fantasy: {
      id: 'fantasy',
      name: '✨ Фэнтези (Светлая)',
      type: 'sprite',
      url: './assets/decks/fantasy.jpg',
      imgW: 1024,
      imgH: 576,
      startX: 68,
      stepX: 94.65,
      cardW: 87,
      startY: 36,
      stepY: 128,
      cardH: 121,
      backCol: 9,
      backRow: 3,
    },
    inferno: {
      id: 'inferno',
      name: '🔥 Инферно (Тёмная)',
      type: 'sprite',
      url: './assets/decks/inferno.jpg',
      imgW: 1024,
      imgH: 576,
      startX: 33,
      stepX: 97.75,
      cardW: 88,
      startY: 30,
      stepY: 132.7,
      cardH: 124,
      backCol: 9,
      backRow: 3,
    },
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
    const st = spriteStyle(theme, col, row);
    Object.assign(el.style, st);
    el.classList.add('sprite-card');
    if (deckThemeId === 'inferno') el.classList.add('inferno-card');
    return true;
  }

  function applyBackSprite(el, deckThemeId) {
    const theme = DECK_THEMES[deckThemeId];
    if (!theme || theme.type !== 'sprite') return false;
    const st = spriteStyle(theme, theme.backCol, theme.backRow);
    Object.assign(el.style, st);
    el.classList.add('sprite-back');
    return true;
  }

  global.BuraDecks = {
    DECK_THEMES,
    applyCardSprite,
    applyBackSprite,
  };
})(typeof window !== 'undefined' ? window : globalThis);
