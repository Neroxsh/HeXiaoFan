function linesFromBoxes(boxes) {
  const items = boxes.map(({ text, box }) => ({
    text: String(text).trim(),
    x: Math.min(...box.map(([x]) => x)),
    y: box.reduce((sum, point) => sum + point[1], 0) / box.length,
    height: Math.max(...box.map((point) => point[1])) - Math.min(...box.map((point) => point[1]))
  })).filter((item) => item.text).sort((a, b) => a.y - b.y);
  const lines = [];
  for (const item of items) {
    const previous = lines.at(-1);
    if (previous && Math.abs(item.y - previous.y) <= Math.max(4, Math.min(item.height, previous.height) * .46)) previous.items.push(item);
    else lines.push({ y: item.y, height: item.height, items: [item] });
  }
  return lines.map(({ items }) => items.sort((a, b) => a.x - b.x).map((item) => item.text).join(' '));
}

function parseMenu(boxes) {
  const rows = [];
  const seen = new Set();
  for (const line of linesFromBoxes(boxes)) {
    const normalized = line.normalize('NFKC').replace(/([0-9])\s*\.\s*([0-9])/g, '$1.$2');
    for (const [, candidate, value] of normalized.matchAll(/([^\d¥￥]+?)\s*(?:¥|￥)?\s*(\d{1,3}(?:\.\d{1,2})?)(?:\s*元)?(?=[\s/]|$|[\u3400-\u9fff])/g)) {
      const name = candidate.trim().replace(/^[：:、|\-—•·元\s]+|[：:、|\-—•·\s]+$/g, '').replace(/\s+/g, '');
      const price = Number(value);
      if (!/[\u3400-\u9fff]/.test(name) || name.length < 2 || name.length > 30 || price <= 0 ||
          /电话|扫码|窗口|时间|地址|起售|菜单|星期|年级|营业|菜品名|合计|食堂|价格|标价|每日|小计|餐厅/.test(name) || seen.has(name)) continue;
      seen.add(name);
      rows.push({ name, price: String(price) });
    }
  }
  return rows.slice(0, 30);
}

module.exports = { linesFromBoxes, parseMenu };
