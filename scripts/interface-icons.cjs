// Original 24-unit interface drawings. Catalog placeholders are deliberately separate.
const { Resvg } = require("@resvg/resvg-js");
const fs = require("node:fs");
const icons = {
  "quick-cup": [
    "M6 4H18V9Q18 15 12 16Q6 15 6 9ZM6 6H2.5Q2.5 12 7 12M18 6H21.5Q21.5 12 17 12M12 16V20M8 21H16",
    "M10 8L12 10L14.5 7.5",
  ],
  "quick-dice": [
    "M3.5 9Q2.5 5.5 6 4.5L15 2.5Q18 2 19 5L21.5 15Q22 18 19 19L9 21.5Q6 22 5.5 19Z",
    "M8 8.6h.1M12.5 12h.1M17 15.4h.1",
  ],
  "quick-book": ["M5 6Q5 3 8 3H16Q19 3 19 6V21L12 17L5 21Z", "M9 8H15"],
  "ui-food": [
    "M2.5 11H21.5Q20 20 12 20Q4 20 2.5 11ZM8 21H16M12 11L18 2M16 11L22 4",
    "M4 8Q5 5 8 6Q9 3 12 5",
  ],
  "category-fruit": [
    "M12 8C4 4 1 11 5 18Q7 22 10 21Q12 20 14 21Q18 22 20 16C22 9 18 5 12 8ZM12 8Q12 4 9 3",
    "M14.5 5Q15.5 2 19 2Q18 5 14.5 5Z",
  ],
  "category-barber": [
    "M9.5 16L20 3M14.5 16L4 3M9.5 18A3.3 3.3 0 1 1 2.9 18A3.3 3.3 0 1 1 9.5 18Z",
    "M21 18A3.3 3.3 0 1 1 14.4 18A3.3 3.3 0 1 1 21 18Z",
  ],
  "ui-store": [
    "M4 11V19Q4 21 6 21H18Q20 21 20 19V11M2 9L5 3H19L22 9Q21 14 17 10Q14 14 12 10Q9 14 7 10Q3 14 2 9Z",
    "M10 20V15H14V20",
  ],
  "category-snack": [
    "M3 6Q3 3 6 3H7Q10 3 10 6V7Q10 10 7 10H6Q3 10 3 7ZM14 6Q14 3 17 3H18Q21 3 21 6V7Q21 10 18 10H17Q14 10 14 7ZM3 17Q3 14 6 14H7Q10 14 10 17V18Q10 21 7 21H6Q3 21 3 18Z",
    "M14.5 17.5H21M17.75 14.25V20.75",
  ],
  "ui-edit": [
    "M16 4L20 8M4 16L16.5 3.5Q18.5 1.5 20.5 3.5Q22.5 5.5 20.5 7.5L8 20L3 21Z",
    "M13 21H21",
  ],
  "ui-campus": [
    "M12 22Q4 15 4 10A8 8 0 1 1 20 10Q20 15 12 22Z",
    "M15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10Z",
  ],
  "ui-photo": [
    "M3 9Q3 6 6 6H8L10 3H14L16 6H18Q21 6 21 9V17Q21 20 18 20H6Q3 20 3 17Z",
    "M16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13Z",
  ],
  "ui-auth": ["M12 2L20 5V11Q20 18 12 22Q4 18 4 11V5Z", "M8 12L11 15L16 9"],
  "ui-contribution": [
    "M2 8L12 3L22 8L12 13ZM3 17L12 22L21 17",
    "M3 12.5L12 17L21 12.5",
  ],
  "ui-mail": ["M5 4.5H19Q22 4.5 22 7.5V16.5Q22 19.5 19 19.5H5Q2 19.5 2 16.5V7.5Q2 4.5 5 4.5Z","M3 6L10.4 12Q12 13.2 13.6 12L21 6"],
  "ui-settings": [
    "M3 7H7M12 7H21M3 17H12M17 17H21M12 7A2.5 2.5 0 1 1 7 7A2.5 2.5 0 1 1 12 7Z",
    "M17 17A2.5 2.5 0 1 1 12 17A2.5 2.5 0 1 1 17 17Z",
  ],
  "ui-activity": [
    "M3 6H21V10Q17 12 21 14V19H3V14Q7 12 3 10Z",
    "M14 9V10M14 14V16",
  ],
  diary: [
    "M4 6Q4 3 7 3H18Q20 3 20 5V21H7Q4 21 4 18ZM4 18Q4 15 7 15H20",
    "M9 8H15",
  ],
  contribute: [
    "M20.5 13V17Q20.5 21 16.5 21H7Q3 21 3 17V7Q3 3 7 3H11",
    "M9 12L18 3Q21 2 21 6L12 15L8 16Z",
  ],
  profile: [
    "M3.5 21C4 12 20 12 20.5 21",
    "M16.5 7.3A4.5 4.5 0 1 1 7.5 7.3A4.5 4.5 0 1 1 16.5 7.3Z",
  ],
};
icons["category-store"] = icons["ui-store"];
icons.canteen = icons["ui-food"];
for (const [name, [main, accent]] of Object.entries(icons)) {
  if(process.argv[2] && name!==process.argv[2])continue;
  const tab = ["canteen", "profile", "diary", "contribute"].includes(name);
  for (const active of tab ? [false, true] : [false]) {
    const ink = tab ? (active ? "#101418" : "#6d737d") : "#23292f";
    const dot = name === "quick-dice";
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="-1 -1 26 26"><g stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="' +
      (active ? 2.1 : 1.7) +
      '"><path stroke="' +
      ink +
      '" d="' +
      main +
      '"/><path stroke="' +
      ink +
      '" stroke-width="' +
      (dot ? 2.9 : 1.95) +
      '" d="' +
      accent +
      '"/></g></svg>';
    fs.writeFileSync(
      "apps/miniprogram/assets/" + name + (active ? "-active" : "") + ".png",
      new Resvg(svg).render().asPng(),
    );
  }
}
