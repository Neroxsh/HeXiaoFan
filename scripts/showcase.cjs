// Local contact sheets made from the installed assets and compiled page screenshots.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage();
    await p.goto(pathToFileURL(path.resolve("preview/index.html")).href);
    async function save(name, width, height, html) {
      await p.setViewportSize({ width, height });
      await p.setContent(
        '<meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,"Microsoft YaHei",sans-serif;color:#162426;background:#eef1f5}img{display:block}</style>' +
          html,
      );
      await p.evaluate(() =>
        Promise.all([...document.images].map((img) => img.decode())),
      );
      const overflow = await p.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          document.documentElement.scrollHeight > innerHeight,
      );
      if (overflow) throw Error("Contact sheet cropped: " + name);
      await p.screenshot({ path: "preview/" + name + ".png" });
    }
    const screens = ["canteen", "menu", "window", "contribute"];
    const row = (prefix) =>
      screens.map((k) => '<img src="' + prefix + k + '.png">').join("");
    const base =
      "<style>body{padding:20px;display:grid;grid-template-columns:repeat(4,300px);gap:20px}img{width:300px;height:650px;border-radius:10px;box-shadow:0 2px 9px #1528300c}b{grid-column:span 4;font-size:20px;line-height:30px}</style>";
    await save("campus", 1300, 690, base + row("screens/"));
    await save(
      "market",
      880,
      927,
      '<style>body{display:flex;gap:20px;padding:20px;background:#edf1f7}img{width:410px;height:887px;border-radius:16px;box-shadow:0 4px 12px #1829480c}</style><img src="screens/canteen.png"><img src="screens/menu.png">',
    );
    if (
      screens.every((k) => fs.existsSync("node_modules/.v81-" + k + ".png"))
    ) {
      await save(
        "comparison",
        1300,
        1460,
        base +
          "<b>上一次预览</b>" +
          row("../node_modules/.v81-") +
          "<b>本次预览</b>" +
          row("screens/"),
      );
    }
    const icons = [
      "cup",
      "dice",
      "tray",
      "duo",
      "fruit",
      "barber",
      "store",
      "snack",
      "pin",
      "layers",
      "awning",
      "pencil",
      "menu",
      "lens",
      "badge",
      "book",
      "heart",
      "notebook",
      "camera",
      "new",
      "bowl",
    ];
    const png = (k) =>
      ('<img src="../apps/miniprogram/assets/felt-' + k + '.png">').replace('felt-duo','fan-duo');
    await save(
      "tuantuan",
      1190,
      642,
      "<style>body{background:#fbfcfd}header{height:248px;background:radial-gradient(ellipse at 46% 120%,#f9e7d8,transparent 69%),linear-gradient(120deg,#e3f1f8,#f3f2fb);display:flex;align-items:center;padding:0 54px;justify-content:space-between}h1{font-size:36px;letter-spacing:-1px;margin:0 0 10px}b{color:#147c60}p{margin:0;font-size:17px;color:#52616a}header img{width:119px}section{display:grid;grid-template-columns:repeat(7,1fr);padding:28px 54px;row-gap:25px}section img{width:96px;justify-self:center}</style><header><div><h1>饭小团<b>.</b></h1><p>饭团和它的校园日常</p></div>" +
        ['write','inspect','love','camera','map','wave'].map(k=>'<img src="../apps/miniprogram/assets/fan-'+k+'.png">').join('') +
        "</header><section>" +
        icons.map(png).join("") +
        "</section>",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
