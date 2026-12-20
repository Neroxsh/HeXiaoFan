const fs = require('node:fs');
const path = require('node:path');

function openStore(file) {
  let saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  let pending = Promise.resolve();
  const persist = (data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = file + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(data));
    fs.renameSync(temporary, file);
    saved = data;
  };

  function adapter(read) {
    const collection = (name) => read()[name] || {};
    const match = (name, filter) => Object.values(collection(name)).filter((item) =>
      Object.entries(filter).every(([key, value]) => item[key] === value));
    return {
      async get(name, id) { return structuredClone(collection(name)[id] || null); },
      async remove(name, id) { delete collection(name)[id]; },
      async put(name, id, value) {
        const data = read();
        data[name] ??= {};
        data[name][id] = structuredClone(value);
      },
      async count(name, filter) { return match(name, filter).length; },
      async list(name, filter, { limit, cursor, contains, offset = 0, descending, ranking, approvals, byTime, boundary }) {
        const rows = match(name, filter).filter((item) =>
          (!contains || item.search.includes(contains)) && (!cursor || (descending ? item.id < cursor : item.id > cursor))
        );
        if(byTime){
          const order=(a,b)=>b.updatedAt-a.updatedAt||b.id.localeCompare(a.id,'en');
          return structuredClone(rows.filter(r=>!boundary||order(r,boundary)>0).sort(order).slice(0,limit));
        }
        rows.sort((a, b) => (approvals ? b.reviewedAt-a.reviewedAt : ranking ? b.count - a.count : 0) || (descending ? b.id.localeCompare(a.id, 'en') : a.id.localeCompare(b.id, 'en')));
        return structuredClone(rows.slice(offset, offset + limit));
      }
    };
  }
  const store = adapter(() => saved);
  store.transaction = (callback) => {
    const operation = pending.then(async () => {
      const draft = structuredClone(saved);
      const result = await callback(adapter(() => draft));
      persist(draft);
      return result;
    });
    pending = operation.catch(() => {});
    return operation;
  };
  store.put = (name, id, value) => store.transaction((tx) => tx.put(name, id, value));
  return store;
}

module.exports = { openStore };
