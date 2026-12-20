// Original flat vector illustrations. Rebuild with npm run art.
const { Resvg } = require('@resvg/resvg-js');
const { writeFileSync } = require('node:fs');
const save = (name, w, h, art, scale = 2) => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '"><g stroke-linecap="round" stroke-linejoin="round">' +
    art +
    '</g></svg>';
  writeFileSync(
    'apps/miniprogram/assets/' + name + '.png',
    new Resvg(svg, { fitTo: { mode: 'zoom', value: scale } }).render().asPng()
  );
};
const ink = '#264f40',
  jade = '#328367',
  mint = '#a3d894',
  yellow = '#ffc357',
  orange = '#f27d42',
  red = '#dc5f3a',
  milk = '#fffbed';
const g = (x, y, s, a, r = 0) =>
  '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')">' + a + '</g>';
const path = (d, f = 'none', l = 'none', w = 2) =>
  '<path d="' + d + '" fill="' + f + '" stroke="' + l + '" stroke-width="' + w + '"/>';
const circle = (x, y, r, f, l = 'none', w = 2) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  f +
  '" stroke="' +
  l +
  '" stroke-width="' +
  w +
  '"/>';
const box = (x, y, w, h, r, f, l = 'none', t = 2) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  f +
  '" stroke="' +
  l +
  '" stroke-width="' +
  t +
  '"/>';
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const tree = (x, y, s, f) =>
  g(
    x,
    y,
    s,
    path('M-10 0Q-24-5-16-22Q-22-32-10-42Q-7-62 5-52Q14-46 13-33Q26-24 17-14Q22 1 4 0Z', f) +
      path('M0 10V-33M0-13L10-23M0-19L-8-27', 'none', ink, 1.6) +
      path('M6-35l2-3M-9-10l-2-4', 'none', milk, 2.2)
  );
const roof = (x, y, s) =>
  g(
    x,
    y,
    s,
    path('M-88 0 Q-55-1-46-25L46-25Q55-1 88 0L81 7H-81Z', '#336d60') +
      path('M-48-27H48M-86 1H86', 'none', ink, 3) +
      times(21, (i) =>
        path('M' + (i - 10) * 4.3 + ' -23 l' + (i - 10) * 2 + ' 21', 'none', '#559383', 1.2)
      ) +
      path('M-89-4L-82 3H82L89-4', 'none', '#224e44', 2.5)
  );
const hall =
  box(-110, 5, 220, 72, 0, '#e9b786') +
  times(
    12,
    (i) => box(-103 + i * 17, 18, 10, 32, 1, '#38685e') + box(-103 + i * 17, 31, 10, 2, 0, '#ffd899')
  ) +
  roof(-72, 6, 0.62) +
  roof(72, 6, 0.62) +
  box(-57, -20, 114, 94, 0, '#ffdfa6') +
  roof(0, -17, 0.93) +
  box(-54, -12, 108, 19, 1, '#c87345') +
  times(11, (i) => box(-51 + i * 10, -10, 3, 16, 0, '#fff2ca')) +
  box(-23, -15, 46, 26, 2, ink, yellow, 1.5) +
  times(4, (i) => box(-16 + i * 9, -7, 5, 9, 0, yellow)) +
  roof(0, 19, 0.87) +
  box(-56, 25, 112, 45, 0, '#874936') +
  times(
    5,
    (i) =>
      box(-51 + 21 * i, 29, 17, 37, 0, '#244b40') +
      box(-49 + i * 21, 31, 13, 16, 0, '#73a49a') +
      path('M' + (-42 + i * 21) + ' 31v34', 'none', '#f6d69e', 1)
  ) +
  times(
    6,
    (i) => box(-56 + i * 21, 25, 5, 43, 0, '#f5ac75') + box(-57 + i * 21, 24, 7, 4, 0, '#ffde99')
  ) +
  times(4, (i) => box(-60 - 3 * i, 67 + 4 * i, 120 + 6 * i, 4, 0, i % 2 ? '#d4a378' : '#fff1cd'));
const mascot =
  path('M-14 19Q-16 29-27 24M13 19L17 29L24 26', 'none', ink, 5) +
  box(11, -9, 23, 30, 9, orange, ink, 2.5) +
  path('M-27 8Q-26-5-11-22 Q-1-32 11-19 Q30 1 24 14Q19 25-9 22Q-28 22-27 8Z', '#fffef6', ink, 2.5) +
  path('M-17-18Q-14-34 4-30Q14-28 15-17L-14-14Q-38-10-32-15Z', jade, ink, 2.5) +
  path('M-9-27Q-3-24-5-18', 'none', mint, 2) +
  circle(-3, -32, 3, yellow, ink, 1.8) +
  circle(-15, 0, 2.4, ink) +
  circle(0, 0, 2.4, ink) +
  circle(-21, 5, 3, '#ffab80') +
  circle(6, 5, 3, '#ffab80') +
  path('M-11 4Q-8 10-5 4', 'none', ink, 2.3) +
  path('M16-6Q9 8 22 15', 'none', ink, 5) +
  path('M-21 13q-12-13-16-3q-1 5 9 9M19 10q-15 8-8 12q4 2 11-5', milk, ink, 2.5);
save('rice', 90, 86, g(46, 45, 1.15, mascot));
const cloud = path('M0 0Q-2-7 10-7C12-27 35-20 36-11Q48-15 49-5Q63-6 64 0Z', '#fffefa');
save(
  'walk',
  390,
  142,
  circle(299, 53, 39, '#ffcf71') +
    g(184, 44, 0.64, cloud) +
    g(317, 38, 0.9, cloud) +
    path('M186 20q5 0 7 5q1-7 7-8M208 27q4 0 6 4q2-6 6-6', 'none', '#567865', 1.5) +
    path('M0 113Q50 96 157 101T390 87V142H0Z', '#b7d79a') +
    tree(180, 104, 0.67, '#89bb84') +
    tree(370, 90, 1.42, '#7faf73') +
    g(286, 74, 0.83, hall) +
    tree(224, 108, 0.84, '#f8b647') +
    tree(344, 106, 1.12, '#95c875') +
    tree(384, 98, 1.44, '#efab45') +
    path('M0 103Q64 96 147 112Q254 133 390 110V142H0Z', '#83b881') +
    path('M0 113Q96 103 172 124L390 119V142H0Z', '#ffe3a6') +
    path(
      'M-8 118Q0 93 13 104Q23 85 38 106Q57 98 73 121L-8 136M316 136Q307 113 331 115Q330 92 354 102Q371 77 385 98Q400 96 401 103V142Z',
      '#488667'
    ) +
    times(13, (i) => circle(326 + i * 6, 123 - ((i * 7) % 17), 1.8, i % 2 ? yellow : milk)) +
    path('M93 118h26M142 124h18M233 117h40M278 123h20', 'none', '#e9b361', 2) +
    path('M170 108h12M176 101h13', 'none', ink, 2) +
    g(210, 87, 0.88, mascot, -9)
);
const outline = (d, f = 'none') => path(d, f, ink, 2.5);
const star = outline('M0-8L2-3L8-2L4 2L5 8L0 5L-5 8L-4 2L-8-2L-2-3Z', milk);
const icons = {
  cup:
    outline('M13 14H6Q5 28 18 27M35 14H42Q43 28 30 27M24 29V38') +
    box(14, 37, 20, 5, 2, orange, ink, 2.5) +
    outline('M10 8H38Q38 32 24 32Q10 32 10 8Z', yellow) +
    g(24, 19, 0.84, star),
  dice:
    g(
      24,
      24,
      1,
      box(-15, -15, 30, 30, 7, '#8bd7b1', ink, 2.6) +
        times(5, (i) => circle([-8, 8, 0, -8, 8][i], [-8, -8, 0, 8, 8][i], 2.6, ink)),
      -14
    ) + path('M38 2V10M34 6H42', 'none', orange, 3),
  lens:
    outline('M6 17Q6 12 11 12H16L19 7H29L32 12H37Q42 12 42 17V34Q42 39 37 39H11Q6 39 6 34Z', orange) +
    circle(24, 25, 9, milk, ink, 2.5) +
    circle(24, 25, 4, yellow) +
    circle(36, 18, 2, milk),
  book:
    box(9, 7, 30, 35, 4, '#ffdb82', ink, 2.6) +
    box(14, 4, 5, 10, 2, jade, ink) +
    box(29, 4, 5, 10, 2, jade, ink) +
    outline('M24 34Q8 24 18 20Q22 19 24 23Q27 18 32 21Q38 26 24 34', orange),
};
for (const [key, v] of Object.entries(icons)) save('quick-' + key, 48, 48, v, 3);

const bowl = outline('M5 23H43Q41 39 24 40Q7 39 5 23Z', mint) + path('M17 41H31', 'none', ink, 3);
const egg =
  outline('M6 28Q11 5 25 8Q33 7 37 19C50 38 31 41 20 39Q3 42 6 28Z', milk) +
  circle(24, 24, 9, yellow, '#d88333');
const leaf =
  outline('M8 40C1 17 18 9 40 8Q44 37 8 40Z', mint) +
  path('M6 42L32 16M18 29L19 19M22 25H31', 'none', jade, 2.5);
const noodles =
  path('M17 23V10H28V22M22 10V21', 'none', '#eea739', 3) +
  path('M14 9L44 4M14 13L45 10', 'none', ink, 2.2) +
  bowl;
const rice = outline('M8 23Q4 14 14 14Q22 3 31 12Q41 11 40 23', milk) + bowl;
const soup = path('M15 17Q21 13 16 7M25 16Q31 12 25 5M34 18Q39 14 34 9', 'none', orange, 2.6) + bowl;
const drink =
  outline('M11 14H38L34 42H16Z', yellow) +
  outline('M24 24L29 5H38M9 14H40') +
  path('M18 30H32', 'none', milk, 4);
const dumpling =
  outline('M5 31Q7 7 27 10Q40 12 44 31Q21 44 5 31Z', milk) +
  path('M10 21L16 25M15 15L20 22M23 13L25 21M31 15L30 21M37 20L34 24', 'none', '#e5a75a', 2);
for (const [name, icon] of Object.entries({ soup, rice, noodles, leaf, egg, drink, dumpling }))
  save('symbol-' + name, 48, 48, icon);
// Matching shopfronts, stationery and tab icons.
const shop = (color, feature) =>
  box(2, 8, 60, 52, 3, '#fff4d9', ink, 2.6) +
  box(8, 23, 48, 30, 1, '#ffe7b7', ink, 2) +
  feature +
  times(7, (i) =>
    path('M' + (4 + 8 * i) + ' 7h8l' + (i - 2) * 1 + ' 10q-4.5 9-10 0Z', i % 2 ? milk : color, ink, 1.5)
  ) +
  box(4, 4, 56, 5, 2, color, ink, 2) +
  box(0, 55, 64, 6, 2, color, ink, 2);
const fruits = times(3, (i) =>
  times(4 - i, (j) =>
    circle(16 + 11 * j + 5 * i, 48 - 9 * i, 6, [orange, yellow, mint, red][(i + j) % 4], ink, 1.4)
  )
);
const scissors =
  path('M24 44L41 27M40 44L23 27', 'none', ink, 3) +
  circle(23, 46, 5, milk, ink, 2.8) +
  circle(41, 46, 5, milk, ink, 2.8) +
  circle(32, 36, 2, yellow, ink, 1.4);
const grocery = times(
  4,
  (i) =>
    box(12 + i * 11, 32, 8, 17, 1, [mint, orange, milk, yellow][i], ink, 1.8) +
    box(14 + i * 11, 28, 4, 5, 1, jade, ink, 1.2)
);
const apple =
  circle(26, 39, 11, red, ink, 2) +
  circle(40, 40, 10, yellow, ink, 2) +
  path('M32 30q3-12 13-8q-3 10-13 8', jade, ink, 2);
const stores = {
  fruit: shop(orange, fruits),
  store: shop(jade, grocery),
  barber: shop('#91bfd7', scissors),
  snack: shop(red, g(9, 18, 0.72, noodles)),
};
for (const [name, v] of Object.entries(stores)) save('mini-' + name, 72, 72, g(4, 3, 1, v));
save(
  'lane',
  390,
  142,
  circle(286, 54, 37, '#ffca66') +
    g(190, 32, 0.61, cloud) +
    g(298, 24, 0.91, cloud) +
    path('M0 108Q52 78 206 107L390 98V142H0Z', '#a5cb7d') +
    tree(206, 108, 1.24, '#9ac780') +
    tree(375, 90, 1.25, '#edaa41') +
    g(220, 44, 1.24, stores.fruit) +
    g(299, 58, 1, stores.barber) +
    tree(373, 110, 0.84, jade) +
    path('M0 123Q70 101 390 114V142H0Z', '#fbd993') +
    g(190, 85, 0.88, mascot, 8) +
    path('M0 115Q10 90 22 103Q42 77 54 114L68 124H0Z', '#538868')
);
const pencil = g(
  26,
  23,
  0.93,
  box(-6, -20, 12, 33, 2, yellow, ink, 2.7) +
    outline('M-6 13L0 23L6 13Z', milk) +
    box(-6, -20, 12, 7, 1, orange, ink, 2.5),
  38
);
const heart = outline('M24 41C19 35 2 26 5 15Q10 2 24 13Q38 2 43 15C46 26 29 35 24 41Z', '#f99773');
const note =
  box(8, 6, 32, 36, 4, milk, ink, 2.6) +
  box(12, 4, 24, 7, 2, mint, ink, 2.4) +
  path('M15 19H32M15 26H25M15 33H23', 'none', jade, 2.6) +
  g(22, 20, 0.6, pencil);
const pin =
  outline('M24 43Q2 24 10 12C17 1 31 1 38 12Q46 24 24 43Z', mint) + circle(24, 19, 6, milk, ink, 2.5);
const badge =
  outline('M24 5L41 11V22Q41 35 24 43Q7 35 7 22V11Z', mint) + path('M16 22L22 28L33 16', 'none', ink, 3);
const sliders =
  path('M7 13H41M7 24H41M7 35H41', 'none', ink, 2.6) +
  circle(16, 13, 4, yellow, ink) +
  circle(32, 24, 4, mint, ink) +
  circle(20, 35, 4, orange, ink);
const person = circle(24, 15, 10, yellow, ink, 3) + outline('M6 42Q7 26 24 26Q41 26 42 42Z', mint);
const calendar =
  box(5, 9, 38, 33, 4, milk, ink, 2.6) +
  box(5, 9, 38, 10, 2, orange, ink, 2.4) +
  path('M14 5V13M33 5V13M18 29H30M24 23V35', 'none', ink, 3);
const flag =
  outline('M12 42V6Q19 2 27 7Q34 11 40 6V29Q32 33 25 28Q18 24 12 28', yellow) + g(26, 17, 0.72, star);
const ui = {
  campus: pin,
  contribution: calendar,
  auth: badge,
  store: g(2, 2, 0.68, stores.fruit),
  heart,
  settings: sliders,
  review: note,
  edit: pencil,
  photo: icons.lens,
  activity: flag,
  food: noodles,
  health: leaf,
};
for (const [name, v] of Object.entries(ui)) save('ui-' + name, 48, 48, v, 2);
for (const [name, v] of Object.entries({
  canteen: soup,
  diary: icons.book,
  contribute: note,
  profile: person,
})) {
  save(name + '-active', 48, 48, v, 1.5);
  save(
    name,
    48,
    48,
    v
      .replaceAll(ink, '#64736c')
      .replace(/fill="#[a-z0-9]+"/g, 'fill="#f7f8f5"')
      .replace('stroke="' + orange + '"', 'stroke="#64736c"'),
    1.5
  );
}
const sprigs = path('M1 26Q10 13 12 4M10 25L22 12M20 28L31 25', 'none', orange, 3);
for (const [name, art] of Object.entries({
  record: note,
  rank: icons.cup,
  meal: rice,
  edit: pencil,
  store: ui.store,
  account: badge,
})) {
  save(
    'mark-' + name,
    100,
    70,
    circle(50, 36, 29, '#ffebbd') +
      g(21, 5, 1.19, art, -3) +
      g(76, 3, 0.7, sprigs) +
      g(11, 54, 0.45, star)
  );
}
