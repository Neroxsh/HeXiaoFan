const { readFile } = require('node:fs/promises');
const { dirname, join } = require('node:path');
const { createWorker, PSM } = require('tesseract.js');
const language = require('@tesseract.js-data/chi_sim');
const { parseMenu } = require('../cloudfunctions/campus/menu-ocr');

async function main() {
  const bytes = await readFile(process.argv[2]);
  const worker = await createWorker(language.code, 1, {
    gzip: language.gzip,
    langPath: join(dirname(language.langPath), '4.0.0_best_int'),
    cacheMethod: 'none'
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const { data } = await worker.recognize(bytes, {}, { blocks: true });
    const boxes = (data.blocks || []).flatMap((block) => block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.map(({ text, bbox: { x0, x1, y0, y1 } }) => ({
        text, box: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
      }))
    ));
    console.log(JSON.stringify(parseMenu(boxes)));
  } finally { await worker.terminate(); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
