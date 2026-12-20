function route(path, params) {
  const query = Object.keys(params)
    .filter((k) => params[k])
    .map((k) => k + '=' + encodeURIComponent(params[k]))
    .join('&');
  wx.navigateTo({ url: '/pages/' + path + '/index?' + query });
}
function workspace(area, place = {}, floor = '', id = '') {
  route('workshop', {
    area,
    campus: place.campusId,
    venue: place.venueId || place.id,
    floor: floor || place.floor,
    id,
  });
}
function submit(kind, venue = {}, floor = '', item = {}) {
  route('submit', {
    kind,
    edit: kind === 'menu' ? '1' : '',
    campus: venue.campusId,
    venue: venue.id,
    floor,
    window: item.windowName,
    locked: item.id,
  });
}
module.exports = { workspace, submit };
