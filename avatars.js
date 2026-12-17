// Layered portraits. The order is shared with saved profiles and room messages.
(function (global) {
  const people = [
    ['boss', 'Дон', '#b85232', '#f0aa73', '#252338', '#ffca60'],
    ['biker', 'Байкер', '#266d86', '#ae6643', '#241e32', '#74eeed'],
    ['queen', 'Королева', '#963469', '#ffbd88', '#782444', '#ffdc71'],
    ['street', 'Скаут', '#1d8273', '#d98650', '#184654', '#b6fa6a'],
    ['cyber', 'Неон', '#403197', '#ef9f88', '#481d7c', '#60fafe'],
    ['wizard', 'Маг', '#315181', '#da885f', '#382456', '#ffd277'],
  ];

  const headwear = {
    boss: '<path fill="#191624" d="M21 39 32 9Q46 4 62 11Q84 4 90 12L99 39Z"/><path fill="#393447" d="M38 13 56 18 49 35 30 34Z"/><path fill="#bf3933" d="M27 28Q60 35 94 28L98 36H24Z"/><ellipse cx="60" cy="39" rx="56" ry="8" fill="#141327"/><path fill="#ffcf70" d="m80 27 5 6-5 6-5-6z"/>',
    biker: '<path fill="#201c2c" d="M24 58 16 34 24 37 23 21 32 23 30 11 50 16 65 5 69 14 87 10 85 18 100 17 92 28 102 31 94 59 85 37Q59 43 34 34Z"/><path fill="#555063" d="M31 25 53 30 67 16 62 26 85 21Q62 37 31 25"/>',
    queen: '<path fill="#70213c" d="M21 56Q12 13 61 13Q109 13 98 63 78 54 68 32 54 49 21 56"/><path fill="#bd3f4f" d="M24 47Q29 23 63 26Q46 40 24 47"/><path fill="#ffc852" stroke="#ffed9e" stroke-width="2" d="M34 30 28 7 48 19 60 2 73 19 93 7 86 30Z"/><path fill="#dd285c" d="m60 11 7 10-7 7-7-7Z"/>',
    street: '<path fill="#17313d" d="M17 49Q16 6 60 6T100 45L80 37 35 39 28 59Z"/><path fill="#32937e" d="M25 41Q34 6 66 8Q91 14 89 34Z"/><path fill="#b6fa6a" d="M28 42Q97 24 116 44L91 50Z"/><path fill="white" d="m60 12 3 7 8 2-7 4 1 7-6-5-8 3 3-7-4-6 8 1Z"/>',
    cyber: '<path fill="#27194c" d="M18 73Q0 11 58 9Q117 8 100 84L85 55 80 32 66 45 70 34Q48 50 31 47L28 74Z"/><path fill="#bd4ffc" d="M20 46Q24 10 73 14Q41 19 36 46Z"/><path fill="#ff76c9" d="M80 15 99 24 96 43Z"/><path stroke="#59f9ff" stroke-width="5" d="m25 31 17-8M21 38 38 30"/>',
    wizard: '<path fill="#352257" d="M12 42 39 20 85 1 105 23 83 16 96 40Z"/><path fill="#7059b3" d="M25 37 46 20 82 5 60 26Z"/><path fill="#ffcd70" d="M19 34Q63 27 94 32L102 40H14Z"/><path fill="#211935" d="M0 46Q60 28 120 46Q65 54 0 46"/><path fill="#fff1ac" d="m60 11 3 9 7 3-7 3-3 9-3-9-7-3 7-3Z"/>',
  };

  function portrait([id, title, bg, skin, coat, accent], index) {
    const both = shape => shape + `<g transform="translate(120 0) scale(-1 1)">${shape}</g>`;
    const longHair = id === 'queen' || id === 'cyber';
    const beard = id === 'wizard' || id === 'biker';
    const brow = id === 'wizard' ? '#fff8ec' : '#321c29';
    return `<svg class="portrait" viewBox="0 0 120 120" role="img" aria-label="${title}" style="--blink:${3.2 + index * .43}s" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="120" fill="${bg}"/>
      <circle cx="60" cy="79" r="60" fill="${accent}" opacity=".28"/>
      <path d="M0 40 120 0V20L0 78Z" fill="white" opacity=".1"/>
      <g class="portrait-body">
        ${longHair ? `<path d="M12 109 19 43Q27 9 61 15T101 43L111 109Z" fill="${coat}"/>` : ''}
        <path d="M1 126Q5 87 60 87T119 126" fill="${coat}"/>
        <path d="M33 92 60 121 87 92" fill="#fff4de"/>
        ${both(`<path d="M36 89 17 105 31 104 26 113 55 125Z" fill="${accent}" opacity=".68"/>`)}
        <path d="M55 104H65L69 120H51Z" fill="${bg}"/>
        <g class="portrait-head">
          ${both(`<ellipse cx="27" cy="62" rx="9" ry="12" fill="${skin}"/><circle cx="25" cy="70" r="4" fill="${accent}"/>`)}
          <path d="M24 47Q25 16 60 16T96 47L92 75Q86 97 60 99Q34 96 28 75Z" fill="${skin}"/>
          <path d="M25 48Q24 85 44 93Q69 105 86 85Q42 94 39 45L89 49 80 33 29 33Z" fill="#762031" opacity=".25"/>
          ${headwear[id]}
          ${both(`<path d="M33 52Q41 47 52 53" fill="none" stroke="${brow}" stroke-width="4.8" stroke-linecap="round"/>
            <g class="portrait-eye"><ellipse cx="44" cy="61" rx="7" ry="8" fill="#fff8ed"/><ellipse cx="45" cy="61" rx="5" ry="7" fill="#201629"/><circle cx="46" cy="58" r="2" fill="white"/></g>
            <ellipse cx="37" cy="70" rx="7" ry="3" fill="#e64141" opacity=".32"/>`)}
          ${['cyber','biker'].includes(id) ? both(`<path d="M24 52 60 54V59L56 60Q54 76 33 68L26 58Z" fill="${id==='cyber'?'#512574aa':'#141425'}" stroke="${accent}" stroke-width="2"/><path d="M33 65 43 55H49L39 67Z" fill="#fff" opacity=".4"/>`) : ''}
          <path d="M59 59 53 72Q59 76 66 70" fill="#a74536" opacity=".5"/>
          ${beard ? `<path d="M27 66Q37 83 60 74Q83 83 93 66L90 86 76 98 60 ${id==='wizard'?116:103} 40 98 30 84Z" fill="${id==='wizard'?'#f2e3ce':'#302534'}"/>` : ''}
          ${id==='boss'?'<path d="M60 76Q53 67 41 77L34 76Q44 91 60 80Q76 91 86 76L79 77Q67 67 60 76" fill="#26182a"/>':''}
          <g fill="none" stroke="#611d2c" stroke-width="3" stroke-linecap="round">
            <path class="mouth-rest" d="M52 84Q60 88 69 82"/>
            <path class="mouth-win" d="M47 82Q60 101 73 82Z" fill="white"/>
            <path class="mouth-loss" d="M51 88Q60 80 69 88"/>
          </g>
        </g>
      </g>
    </svg>`;
  }

  const CHARACTERS = people.map((p, i) => ({ id: p[0], title: p[1], svg: portrait(p, i) }));
  function getAvatarSvg(index) {
    return (CHARACTERS[index] || CHARACTERS[0]).svg;
  }
  global.BuraAvatars = { CHARACTERS, getAvatarSvg };
})(typeof window !== 'undefined' ? window : globalThis);
