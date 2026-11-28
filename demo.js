/* A made-up record with original artwork, so the shelf isn't empty on first run. */
(function () {
  const svg = (w, h, body) =>
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`);

  const serif = "font-family='Georgia, serif'";
  const sans = "font-family='Helvetica, Arial, sans-serif'";

  const front = svg(1000, 1000, `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0f1d3a"/><stop offset=".55" stop-color="#3a4f7a"/><stop offset="1" stop-color="#e59a5c"/>
      </linearGradient>
      <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1a2b4a"/><stop offset="1" stop-color="#0a1220"/>
      </linearGradient>
    </defs>
    <rect width="1000" height="1000" fill="url(#sky)"/>
    <circle cx="700" cy="300" r="110" fill="#f6e7c1"/>
    <circle cx="745" cy="275" r="100" fill="#3a4f7a" opacity=".35"/>
    <rect y="640" width="1000" height="360" fill="url(#sea)"/>
    ${Array.from({ length: 14 }, (_, i) => `<rect x="${640 + (i % 3) * 18}" y="${660 + i * 22}" width="${120 - i * 6}" height="3" fill="#f6e7c1" opacity="${0.6 - i * 0.04}"/>`).join('')}
    <path d="M180 640 L260 560 L560 560 L620 640 Z" fill="#0b0f18"/>
    <rect x="300" y="500" width="180" height="60" fill="#0b0f18"/>
    <rect x="410" y="440" width="22" height="60" fill="#0b0f18"/>
    ${[320, 360, 400, 440].map(x => `<rect x="${x}" y="518" width="16" height="16" fill="#f3c36b"/>`).join('')}
    <text x="80" y="140" ${serif} font-size="92" fill="#f6e7c1" font-style="italic">Night Ferry</text>
    <text x="84" y="200" ${sans} font-size="30" letter-spacing="10" fill="#f6e7c1" opacity=".85">THE PAPER LANTERNS</text>
    <text x="84" y="940" ${sans} font-size="18" letter-spacing="4" fill="#f6e7c1" opacity=".5">STEREO · HL 1047</text>
  `);

  const tracks = [
    ['Harbour Lights', '3:41'], ['Crossing at Ten', '4:12'], ['Salt in the Radio', '3:05'], ['The Purser', '5:20'],
    ['Lantern Song', '2:58'], ['Fog Horn Waltz', '4:44'], ['Far Shore', '3:37'], ['Last Boat Home', '6:02'],
  ];
  const back = svg(1000, 1000, `
    <rect width="1000" height="1000" fill="#efe6d2"/>
    <rect x="40" y="40" width="920" height="920" fill="none" stroke="#1a2b4a" stroke-width="3"/>
    <text x="90" y="140" ${serif} font-size="54" font-style="italic" fill="#1a2b4a">Night Ferry</text>
    <text x="92" y="182" ${sans} font-size="18" letter-spacing="6" fill="#1a2b4a">THE PAPER LANTERNS</text>
    <text x="90" y="270" ${sans} font-size="20" letter-spacing="4" fill="#b4441f">SIDE ONE</text>
    ${tracks.slice(0, 4).map(([t, d], i) => `<text x="90" y="${320 + i * 46}" ${serif} font-size="28" fill="#1d1a16">${i + 1}. ${t}</text><text x="470" y="${320 + i * 46}" ${sans} font-size="22" fill="#5d564c" text-anchor="end">${d}</text>`).join('')}
    <text x="540" y="270" ${sans} font-size="20" letter-spacing="4" fill="#b4441f">SIDE TWO</text>
    ${tracks.slice(4).map(([t, d], i) => `<text x="540" y="${320 + i * 46}" ${serif} font-size="28" fill="#1d1a16">${i + 1}. ${t}</text><text x="910" y="${320 + i * 46}" ${sans} font-size="22" fill="#5d564c" text-anchor="end">${d}</text>`).join('')}
    <line x1="90" y1="560" x2="910" y2="560" stroke="#1a2b4a" stroke-width="1"/>
    <text x="90" y="610" ${serif} font-size="21" fill="#3a332a" font-style="italic">Recorded over four nights on the 22:40 crossing and in a</text>
    <text x="90" y="642" ${serif} font-size="21" fill="#3a332a" font-style="italic">rented boathouse on the north quay. Some of the engine noise is real.</text>
    <text x="90" y="720" ${sans} font-size="16" fill="#5d564c">Produced by Ada Merrow · Engineered by Tom Ilse · Sleeve photograph by R. Okafor</text>
    <text x="90" y="748" ${sans} font-size="16" fill="#5d564c">All songs by The Paper Lanterns except "Fog Horn Waltz" (trad., arr. Lanterns)</text>
    <rect x="90" y="820" width="180" height="90" fill="none" stroke="#1d1a16" stroke-width="2"/>
    ${Array.from({ length: 28 }, (_, i) => `<rect x="${100 + i * 6}" y="830" width="${i % 3 ? 2 : 4}" height="60" fill="#1d1a16"/>`).join('')}
    <text x="910" y="900" ${sans} font-size="16" fill="#5d564c" text-anchor="end">Harbourlight Records · HL 1047 · Stereo</text>
  `);

  const page = (n, title, lines, accent) => svg(800, 800, `
    <rect width="800" height="800" fill="#f7f2e6"/>
    <text x="70" y="110" ${sans} font-size="16" letter-spacing="5" fill="${accent}">${title.toUpperCase()}</text>
    ${lines.map((l, i) => `<text x="70" y="${170 + i * 38}" ${serif} font-size="25" fill="#2a251e"${l.startsWith('—') ? " font-style='italic' fill-opacity='.7'" : ''}>${l}</text>`).join('')}
    <text x="730" y="760" ${sans} font-size="14" fill="#8a8172" text-anchor="end">${n}</text>
  `);

  const notes = [
    svg(800, 800, `
      <rect width="800" height="800" fill="#1a2b4a"/>
      <circle cx="560" cy="250" r="90" fill="#f6e7c1"/>
      <text x="70" y="560" ${serif} font-size="70" font-style="italic" fill="#f6e7c1">Night Ferry</text>
      <text x="72" y="610" ${sans} font-size="20" letter-spacing="7" fill="#f6e7c1" opacity=".8">LYRICS &amp; NOTES</text>`),
    page(2, 'Harbour Lights', [
      'The harbour lights are counting down', 'the minutes till we go,', 'I left my coat on Market Street,',
      'I left the porch light low.', '', 'And every buoy is a bell', 'that rings for someone gone —',
      'so hold the rail and hold my hand', 'and let the dark come on.', '', '— words: M. Hale'], '#b4441f'),
    page(3, 'Crossing at Ten', [
      'Ten o’clock and the deck is wet,', 'the bar is running dry,', 'a man from Leith is selling maps',
      'of places you can’t buy.', '', 'We crossed at ten, we crossed at ten,', 'we never crossed again,',
      'the water keeps the promises', 'it never made to men.'], '#b4441f'),
    page(4, 'About these songs', [
      'We wrote most of this record on the', 'night boat, where nobody can reach you',
      'for six hours and the coffee is free', 'after midnight.', '',
      'The organ on "The Purser" is the one', 'in the ship’s lounge. The captain let',
      'us record it on the condition that we', 'played "Fog Horn Waltz" for his mother.', 'We did. She requested it twice.', '',
      '— M.H., J.K., S.O., P.D.'], '#1a2b4a'),
    page(5, 'Personnel', [
      'Maren Hale — vocals, acoustic guitar', 'Jonah Keel — electric guitar, lap steel',
      'Sunny Obi — bass, harmonium', 'Pia Dunmore — drums, ship’s bell', '',
      'with', 'Ada Merrow — piano on 4, 8', 'The Northbound Strings on 6', '',
      'Mastered at Quayside Cutting Rooms', 'Thanks to everyone on the 22:40'], '#1a2b4a'),
    svg(800, 800, `
      <rect width="800" height="800" fill="#efe6d2"/>
      <text x="400" y="380" ${serif} font-size="40" font-style="italic" fill="#1a2b4a" text-anchor="middle">for everyone</text>
      <text x="400" y="430" ${serif} font-size="40" font-style="italic" fill="#1a2b4a" text-anchor="middle">waiting on the far shore</text>`),
  ];

  const disc = svg(1000, 1000, `
    <defs><radialGradient id="g"><stop offset="0" stop-color="#1c1c1c"/><stop offset="1" stop-color="#0d0d0d"/></radialGradient></defs>
    <circle cx="500" cy="500" r="498" fill="url(#g)"/>
    ${Array.from({ length: 60 }, (_, i) => `<circle cx="500" cy="500" r="${180 + i * 5.2}" fill="none" stroke="#2a2a2a" stroke-width="${i % 9 === 0 ? 2.5 : 0.8}"/>`).join('')}
    <circle cx="500" cy="500" r="170" fill="#b4441f"/>
    <circle cx="500" cy="500" r="160" fill="none" stroke="#f6e7c1" stroke-width="2" opacity=".6"/>
    <text x="500" y="420" ${sans} font-size="22" letter-spacing="6" fill="#f6e7c1" text-anchor="middle">HARBOURLIGHT</text>
    <text x="500" y="590" ${serif} font-size="26" font-style="italic" fill="#f6e7c1" text-anchor="middle">Night Ferry · Side One</text>
    <text x="500" y="620" ${sans} font-size="16" fill="#f6e7c1" text-anchor="middle" opacity=".8">THE PAPER LANTERNS · HL 1047-A</text>
    <circle cx="500" cy="500" r="9" fill="#f3efe7"/>
  `);

  window.DEMO_ALBUM = {
    id: 'demo-night-ferry',
    title: 'Night Ferry',
    artist: 'The Paper Lanterns',
    year: '1974',
    format: 'vinyl',
    source: 'Sample record',
    images: [
      { type: 'front', src: front },
      { type: 'back', src: back },
      ...notes.map(src => ({ type: 'notes', src })),
      { type: 'disc', src: disc },
    ],
  };
})();
