// Original line illustrations, local assets for native WXML.
const { Resvg } = require('@resvg/resvg-js'),
  fs = require('node:fs'),
  path = require('node:path');
const ink = '#154b41',
  red = '#bf4f32',
  gold = '#f3b44e',
  jade = '#97c2a6',
  paper = '#fffcf1';
const save = (name, body, w = 48, h = 48, width = 144, fonts = false) => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" stroke="' +
    ink +
    '" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' +
    body +
    '</svg>';
  fs.writeFileSync(
    path.join(__dirname, '../apps/miniprogram/assets', name + '.png'),
    new Resvg(svg, {
      fitTo: { mode: 'width', value: width },
      font: { loadSystemFonts: false, fontFiles: fonts ? ['C:/Windows/Fonts/msyhbd.ttc'] : [] },
    })
      .render()
      .asPng(),
  );
};
const P = (d, c = 'none', s = ink, w = 1.8) =>
    '<path d="' + d + '" fill="' + c + '" stroke="' + s + '" stroke-width="' + w + '"/>',
  C = (x, y, r, f, s = 'none') =>
    '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '" stroke="' + s + '"/>';
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
save(
  'swifts',
  P(
    'M1 5Q15 6 19 15Q22 4 40 0Q25 8 19 23Q15 11 1 5M49 24Q59 22 65 29Q67 22 77 19Q69 24 66 35Q59 27 49 24',
    ink,
    'none',
  ),
  79,
  36,
  190,
);
save(
  'breeze',
  P(
    'M2 26H51Q62 26 61 18T48 17M25 32H99M77 25H93Q101 24 100 16Q102 5 114 8Q123 9 120 16Q118 21 112 17M117 26H150M220 12H315M248 19H284Q293 20 292 26T284 27M191 47H232M134 50H172M196 8H211',
    'none',
    '#aa7446',
    1.1,
  ),
  318,
  56,
  636,
);
let branch = P(
  'M197 0Q177 41 84 92M166 54L157 29M143 69L107 54M129 77L123 111M164 53L175 100M109 80L60 71M84 92L43 109',
  'none',
  ink,
  2,
);
for (const [x, y, a, s] of [
  [164, 46, -10, 1],
  [144, 67, -62, 0.93],
  [124, 80, 190, 0.95],
  [171, 68, 146, 0.95],
  [97, 80, -75, 0.71],
  [84, 92, 217, 0.72],
  [56, 104, -100, 0.6],
  [184, 20, -65, 0.71],
  [68, 106, 166, 0.56],
]) {
  branch +=
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ')rotate(' +
    a +
    ')scale(' +
    s +
    ')">' +
    P(
      'M0 0Q-7 -31 -28 -38Q-26 -55 -3 -55L0 -48L4 -55Q25 -54 28 -39Q8 -33 0 0',
      a % 2 ? '#dc9539' : '#efc45c',
      '#bb8336',
      1,
    ) +
    repeat(7, (i) =>
      P(
        'M0 -2Q' + (i - 3) * 2 + ' -28 ' + (i - 3) * 8 + ' ' + (-47 + Math.abs(i - 3) * 2),
        'none',
        '#ffe79d',
        0.85,
      ),
    ) +
    '</g>';
}
save('ginkgo', branch, 198, 151, 380);
save(
  'leaf',
  P('M20 38Q19 22 2 16Q5 3 20 3V8L23 3Q35 4 39 13Q26 19 20 38', '#edaf46', '#d19636', 1) +
    P('M20 34Q17 16 9 12M20 34L18 14M20 34L25 11M20 34Q24 18 32 12', 'none', '#ffe595', 1),
  42,
  40,
  90,
);
const star = P('M24 11L27 18L35 19L29 25L30 33L24 29L17 33L19 25L13 19L21 18Z', gold);
const bowl =
  P('M5 23H43Q41 38 24 39Q8 38 5 23Z', paper) +
  P('M8 30H40Q34 39 24 39Q14 39 8 30Z', jade) +
  P('M17 42H31M12 34H36');
const steam = P('M14 19C21 13 9 12 15 7M24 18C31 11 19 10 25 3M33 18C39 14 29 12 34 8', 'none', red);
const plate = (fill) => C(24, 24, 16, fill, ink) + C(24, 24, 12, paper, ink);
const icons = {
  'quick-cup':
    P('M12 10H5Q5 28 19 27M35 10H43Q42 26 29 27M24 31V39M15 42Q24 35 33 42Z', gold) +
    P('M12 6H36Q36 31 24 32Q12 31 12 6Z', gold) +
    '<g transform="translate(11 6) scale(.54)">' +
    star +
    '</g>',
  'quick-dice':
    P('M4 13L22 4L43 11L45 33L27 44L6 36Z', paper) +
    P('M4 13L25 20L43 11L22 4Z', gold) +
    P('M25 20L27 44L45 33L43 11Z', jade) +
    C(14, 27, 3.6, red) +
    C(20, 10, 1.9, ink) +
    C(28, 13, 1.9, ink) +
    C(32, 24, 2, ink) +
    C(36, 28, 2, ink) +
    C(40, 32, 2, ink),
  'quick-lens':
    P('M4 17Q4 12 9 12H15L19 7H29L33 12H40Q44 12 44 17V36Q44 40 40 40H8Q4 40 4 36Z', paper) +
    P('M4 20H44V34H4Z', jade) +
    C(24, 26, 10, paper, ink) +
    C(24, 26, 6, gold, ink) +
    C(37, 16, 1.8, red),
  'quick-book':
    P('M7 10Q14 6 24 11Q34 4 42 8V39Q32 36 24 41Q15 37 6 41Z', paper) +
    P('M24 12V41M11 17L18 16M11 23L18 22M11 29L18 28') +
    P('M29 6L37 4V25L33 21L29 25Z', gold),
  'symbol-noodles':
    bowl +
    P('M15 22V12M19 23V11M23 23V10M27 23V10', 'none', '#d2983c', 2.5) +
    P('M11 11L42 3M11 15L43 8'),
  'symbol-rice':
    P('M8 22Q8 15 14 15Q16 9 24 10Q30 5 34 13Q42 13 41 23', paper) +
    P('M17 17L19 16M25 14L27 15M34 19L32 18') +
    bowl,
  'symbol-egg': plate(jade) + C(24, 24, 7, gold),
  'symbol-leaf':
    P('M7 39Q1 11 41 6Q43 42 7 39Z', jade) + P('M5 44L33 15M15 34V22M15 34L29 30M24 25L25 16'),
  'symbol-drink':
    P('M10 16L14 42H35L38 16Z', paper) +
    P('M12 25H37L35 42H14Z', gold) +
    P('M8 16H40M24 31L29 6L40 3') +
    C(20, 37, 1.5, ink) +
    C(26, 36, 2, ink) +
    C(31, 38, 1.6, ink),
  'symbol-soup': bowl + steam,
  'symbol-dumpling':
    P('M3 29Q14 2 29 13Q42 16 44 31Q24 43 3 29Z', paper) +
    P('M3 29Q5 37 9 30Q13 38 17 32Q22 39 26 33Q31 39 34 32Q40 36 44 31Q24 25 3 29Z', gold) +
    P('M12 26Q25 19 36 26'),
  'mini-fruit':
    P('M24 14Q3 5 7 28Q11 45 24 40Q38 45 41 24Q43 7 24 14Z', '#ec9467') +
    P('M24 17L20 4M25 11Q34 -1 39 4Q36 12 25 11Z', jade) +
    P('M12 24Q12 18 16 18', 'none', paper),
  'mini-barber':
    P('M14 30L39 4Q42 12 20 29M32 31L8 5Q6 15 27 29', jade) +
    C(13, 36, 7, paper, ink) +
    C(34, 36, 7, gold, ink) +
    C(23, 22, 2, gold, ink),
  'mini-store':
    P('M7 17H41V42H7Z', paper) +
    P('M10 6H38L44 17Q39 24 34 17Q29 24 24 17Q19 24 14 17Q9 24 4 17Z', jade) +
    P('M14 17L17 6M24 17V6M34 17L31 6M12 42V26H22V42M27 25H36V34H27Z', gold),
  'mini-snack':
    P('M9 18H39L42 42H6Z', gold) + P('M17 24V12A7 7 0 0 1 31 12V24') + P('M17 30Q24 39 31 30'),
};
for (const [key, v] of Object.entries(icons)) save(key, v);
const tabShapes = [
  bowl + steam,
  icons['quick-book'],
  P('M29 10H8V41H38V24M14 19H22M14 26H19M14 33H21') + P('M23 31L25 23L40 6L45 10L30 28Z', gold),
  C(24, 14, 9, paper, ink) + P('M7 42Q7 26 24 26Q41 26 41 42Z', jade),
];
['canteen', 'diary', 'contribute', 'profile'].forEach((k, i) => {
  save(k + '-active', tabShapes[i], 48, 48, 80);
  save(
    k,
    tabShapes[i]
      .replaceAll(ink, '#60746d')
      .replaceAll(jade, 'none')
      .replaceAll(gold, 'none')
      .replaceAll(red, '#60746d'),
    48,
    48,
    80,
  );
});

const motifs = {
  rank: 'quick-cup',
  record: 'quick-book',
  meal: 'symbol-noodles',
  store: 'mini-store',
  account: 'symbol-rice',
  edit: 'mini-barber',
};
for (const [name, key] of Object.entries(motifs)) {
  let body =
    C(46, 40, 34, '#f8ecd2') +
    C(46, 40, 31, 'none', '#bd6a41') +
    repeat(
      32,
      (i) =>
        '<g transform="rotate(' + i * 11.25 + ' 46 40)">' + P('M46 12V14', 'none', '#bd6a41', 1) + '</g>',
    ) +
    '<g transform="translate(24 18) rotate(-9 22 22) scale(.93)">' +
    (name === 'edit' ? tabShapes[2] : icons[key]) +
    '</g>';
  body += repeat(3, (i) => P('M61 ' + (52 + i * 5) + 'q9 -6 19 -2t18 -1', 'none', '#b96742', 1.2));
  save('mark-' + name, body, 100, 80, 250);
}
for (const [key, v] of Object.entries({
  'ui-store': 'mini-store',
  'ui-food': 'symbol-noodles',
  'ui-photo': 'quick-lens',
  'ui-heart': 'quick-book',
}))
  save(key, icons[v]);
save('ui-edit', tabShapes[2]);
save('ui-campus', P('M24 44Q8 26 8 18A16 16 0 1 1 40 18Q40 27 24 44Z', jade) + C(24, 18, 6, paper, ink));
save(
  'ui-contribution',
  P('M4 31L24 40L44 31M4 24L24 33L44 24M4 16L24 7L44 16L24 25Z', jade) + P('M19 16H29M24 12V20'),
);
save(
  'ui-auth',
  P('M7 11L24 4L41 11V22Q41 35 24 44Q7 35 7 22Z', jade) + P('M16 22L22 28L33 16', 'none', ink, 2.5),
);
save(
  'ui-settings',
  P('M7 12H41M7 24H41M7 36H41') +
    C(16, 12, 4, gold, ink) +
    C(33, 24, 4, jade, ink) +
    C(21, 36, 4, paper, ink),
);
save(
  'seal',
  C(50, 50, 46, 'none', red) +
    C(50, 50, 41, 'none', red) +
    repeat(
      24,
      (i) => '<g transform="rotate(' + i * 15 + ' 50 50)">' + P('M50 13V16', 'none', red, 1.5) + '</g>',
    ) +
    '<g transform="translate(26 25)">' +
    (bowl + steam).replaceAll(ink, red).replaceAll(jade, paper) +
    '</g>',
  100,
  100,
  210,
);

// Bold modern lettering and a small carved bowl. The original architecture stays untouched.
for (const night of [true, false]) {
  const tint = night ? '#fff2cb' : '#164d40';
  save(
    night ? 'evening' : 'letter',
    '<text x="2" y="67" font-size="69" font-family="Microsoft YaHei" font-weight="700" stroke-width="0.8" stroke="' +
      tint +
      '" fill="' +
      tint +
      '">河小饭</text><g transform="translate(218 18) rotate(-5)"><rect width="25" height="32" rx="4" fill="' +
      red +
      '" stroke="none"/>' +
      P('M4 14H21Q19 22 12 22T4 14M9 25H16M9 10Q12 8 9 6M15 10Q17 8 15 5', 'none', paper, 1.7) +
      '</g>',
    250,
    81,
    670,
    true,
  );
}
