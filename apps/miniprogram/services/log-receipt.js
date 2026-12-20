// A transient acknowledgement shared by the two recording flows. No persisted data.
let last;
exports.mark = (day) => {
  last = { day, time: Date.now() };
};
exports.take = () => {
  const receipt = last;
  last = null;
  return receipt && Date.now() - receipt.time < 15000 ? receipt.day : '';
};

let deleted;
exports.trash = (row, index) => {
  deleted = { row, index, expiry: Date.now() + 9000 };
};
exports.removed = () => {
  if (deleted?.expiry <= Date.now()) deleted = null;
  return deleted;
};
exports.forget = () => {
  deleted = null;
};
