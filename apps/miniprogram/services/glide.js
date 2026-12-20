// Observe horizontal intent without capturing vertical list scrolling. A cancelled drag never selects.
const glide = {
  glideStart(e) {
    const t = e.touches;
    if (!t || t.length !== 1) return this.glideCancel();
    this.gesture = { start:e.timeStamp, x: t[0].clientX, y: t[0].clientY };
  },
  glideMove(e) {
    const g = this.gesture,
      t = e.touches;
    if (!g) return;
    if (t.length !== 1) return this.glideCancel();
    const dx = t[0].clientX - g.x,
      dy = t[0].clientY - g.y;
    if (Math.abs(dy) > 10 && Math.abs(dx) < Math.abs(dy) * 1.7) return this.glideCancel();
    if (!g.horizontal && Math.abs(dx) < 10) return;
    g.horizontal = true;
    const pair=['windows','dishes'].includes(this.data.mode)||['month','map'].includes(this.data.mode);
    const start=+(this.data.mode==='dishes'||this.data.mode==='map');
    const bounded=pair&&((start===0&&dx>0)||(start===1&&dx<0));
    const amount=Math.round((bounded?14:52)*Math.tanh(dx/107));
    const progress=Math.max(0,Math.min(1,start-dx/112));
    if (g.delta === amount) return;
    g.delta = amount;
    this.setData({
      gliding: true,
      glideProgress:progress.toFixed(3),
      markerStyle:'transform:translate3d('+(progress*59).toFixed(1)+'px,0,0) scaleX('+(1+Math.sin(progress*Math.PI)*.65).toFixed(3)+')',
      glideStyle: 'transform:translate3d(' + amount + 'px,0,0)',
      leanStyle:
        'transform:translate3d(' + amount * 0.4 + 'px,0,0) rotate(' + Math.round(amount * 0.3) + 'deg)',
    });
  },
  glideCancel() {
    this.gesture = null;
    if (this.data.gliding) this.setData({ gliding: false, glideStyle: '', leanStyle: '',markerStyle:'',glideProgress:'' });
  },
  glideEnd(e) {
    const g = this.gesture,
      t = e.changedTouches?.[0];
    this.glideCancel();
    if (!g || !t) return;
    const dx = t.clientX - g.x,
      dy = t.clientY - g.y;
    const elapsed=e.timeStamp-g.start;
    const threshold=elapsed>0&&elapsed<190?34:54;
    if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.85) return;
    return this.turnPage(dx < 0 ? 1 : -1);
  },
};
module.exports = glide;
