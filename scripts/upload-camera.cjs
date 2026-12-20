const {Resvg}=require('@resvg/resvg-js');
const fs=require('node:fs');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="168" height="144" viewBox="0 0 56 48">
<path d="M9 9h5l2-4q1-3 5-3h9q4 0 5 3l2 4h5q7 0 7 7v17q0 7-7 7H9q-7 0-7-7V16q0-7 7-7Z" fill="#596e9d"/>
<circle cx="25" cy="23" r="9.4" fill="none" stroke="#fff" stroke-width="3"/>
<circle cx="41" cy="15" r="1.8" fill="#ffde96"/>
<circle cx="44" cy="36" r="10.5" fill="#338379" stroke="white" stroke-width="2.5"/>
<path d="M44 31.8v8.4M39.8 36h8.4" stroke="white" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;
fs.writeFileSync('apps/miniprogram/assets/upload-camera.png',new Resvg(svg).render().asPng());
