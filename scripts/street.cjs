// Campus street vignette for the life section, in the same ink and paper palette as the hall.
const { Resvg } = require("@resvg/resvg-js");
const { writeFileSync } = require("node:fs");
const ink = "#386952",
  paper = "#fff9e9",
  shade = "#e0eada",
  moss = "#a7c584",
  light = "#eeb254";
const path = (d, fill = "none", w = 1.6, stroke = ink) =>
  '<path d="' +
  d +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  w +
  '" fill="' +
  fill +
  '"/>';
const rect = (x, y, w, h, f = paper, s = 1.6) =>
  path("M" + x + " " + y + "h" + w + "v" + h + "h-" + w + "Z", f, s);
const dot = (x, y, r, fill = "none", w = 1.6) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  fill +
  '" stroke="' +
  ink +
  '" stroke-width="' +
  w +
  '"/>';
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const group = (x, y, k, s) =>
  '<g transform="translate(' +
  x +
  " " +
  y +
  ") scale(" +
  k +
  ')">' +
  s +
  "</g>";
const tree =
  path(
    "M-28 -65Q-54 -78 -36 -96Q-40 -116 -22 -119Q-14 -145 5 -131Q30 -137 30 -109Q50 -103 39 -86Q45 -64 25 -62Q8 -44 -7 -58Q-22 -52 -28 -65Z",
    moss,
  ) +
  path(
    "M-36 -96Q-40 -116 -22 -119Q-14 -145 5 -131Q30 -137 30 -109Q12 -116 5 -98Q-17 -110 -22 -85Z",
    "#cfde99",
    0,
  ) +
  path(
    "M-6 0L-1 -70L-19 -92M-1 -70L19 -99M0 -69L4 -113M1 -61L25 -78M1 0V-60M-30 -104l6 -2m9 -6l6 -4m20 5l4 -3m12 23l4 -3m-61 20l6 2",
    "none",
    2,
  );
const bike =
  dot(0, 0, 14) +
  dot(48, 0, 14) +
  path(
    "M0 0L17 -22L24 0H0M24 0L41 -23L48 0L39 -32H32M17 -22H41M17 -22L15 -29M9 -29H21",
    "none",
    2.4,
  ) +
  dot(24, 0, 3, light) +
  path("M42 -28H58L55 -18H45Z", light);
const shop =
  rect(115, 69, 183, 104) +
  rect(110, 59, 198, 9, shade) +
  rect(120, 49, 178, 10) +
  repeat(8, (i) => rect(127 + i * 21, 53, 11, 3, shade, 1)) +
  rect(129, 95, 68, 67, shade) +
  rect(205, 96, 33, 77, ink) +
  rect(209, 101, 25, 64, shade) +
  rect(244, 95, 44, 67, shade) +
  path(
    "M132 133H196M244 133H287M163 100V162M266 100V162M215 137V145M135 122L149 109M142 125L152 115M249 122L260 111M215 124L225 114",
  ) +
  repeat(5, (i) =>
    rect(
      133 + i * 12,
      148 - (i % 2) * 4,
      8,
      12 + (i % 2) * 4,
      i % 2 ? paper : light,
      1,
    ),
  ) +
  path("M115 70H298L310 93H102Z", paper) +
  repeat(16, (i) => {
    const x = 102 + i * 13;
    return path(
      "M" +
        (115 + i * 11.44) +
        " 70L" +
        x +
        " 93v4q6.5 12 13 0v-4L" +
        (115 + (i + 1) * 11.44) +
        " 70Z",
      i % 2 ? paper : "#83ae87",
      1.3,
    );
  }) +
  path("M102 93H310M115 168H204M240 168H296") +
  rect(178, 34, 66, 27, paper, 2) +
  path("M189 47h9m26 0h9M202 45h18q-1 9 -9 9t-9 -9Z", light) +
  path("M208 42l1 -3m4 3l1 -3");
const art =
  path("M4 174H352M25 180H173M188 180H336M61 187H123M213 187H263") +
  group(319, 173, 0.92, tree) +
  group(44, 173, 0.71, tree) +
  group(84, 173, 1.12, tree) +
  shop +
  group(311, 174, 0.62, tree) +
  group(54, 161, 1.16, bike) +
  rect(273, 154, 22, 19, light) +
  path(
    "M284 154Q254 130 278 136L284 151Q276 111 292 129L286 151Q304 127 302 145L290 154Z",
    moss,
  ) +
  path(
    "M150 174L156 140H175L181 174M174 174L169 140M155 148H169M155 154H169M154 160H169",
    paper,
    2,
  );
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="400" viewBox="0 0 360 200"><g stroke-linecap="round" stroke-linejoin="round">' +
  art +
  "</g></svg>";
writeFileSync(
  "apps/miniprogram/assets/street.png",
  new Resvg(svg).render().asPng(),
);

const night = svg
  .replaceAll(ink, "#d6dcae")
  .replaceAll(paper, "#29495a")
  .replaceAll(shade, "#ffda86")
  .replaceAll(moss, "#315854")
  .replaceAll("#cfde99", "#517560")
  .replaceAll("#83ae87", "#42806b")
  .replace('width="720" height="400"', 'width="540" height="300"');
writeFileSync(
  "apps/miniprogram/assets/street-night.png",
  new Resvg(night).render().asPng(),
);
