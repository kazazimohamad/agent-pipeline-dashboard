// Static line icons and the two drawn characters (robot, brain).
// Only fixed strings from this file are parsed as markup here; no data passes through.
const P = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  inbox: '<path d="M4 13 6.5 5h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 13h18"/>',
  puzzle: '<path d="M9 4h4v2.2a1.8 1.8 0 1 0 3.6 0V4H20v5h-2.2a1.8 1.8 0 1 0 0 3.6H20V19h-5v-2.2a1.8 1.8 0 1 0-3.6 0V19H5v-6h1.8a1.8 1.8 0 1 0 0-3.6H5V4z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4"/>',
  tex: '<path d="M5 6h14M9 6v12M15 6v12M7 18h4M13 18h4"/>',
  file: '<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M13.5 3v5.5H19M8.5 13h7M8.5 16.5h4.5"/>',
  cursor: '<path d="m5 4 13 6.2-5.4 1.9L10.7 18z"/><path d="m13 13 5 6"/>',
  camera: '<rect x="3" y="7" width="18" height="12.5" rx="2.5"/><circle cx="12" cy="13.2" r="3.4"/><path d="M8.5 7 10 4.5h4L15.5 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6h5"/>',
  list: '<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20"/><circle cx="4.5" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.5" cy="12" r=".9" fill="currentColor"/><circle cx="4.5" cy="17.5" r=".9" fill="currentColor"/>',
  flow: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="12" r="2.2"/><circle cx="6" cy="18" r="2.2"/><path d="M8.2 6H12a3 3 0 0 1 3 3v.8M8.2 18H12a3 3 0 0 0 3-3v-.8"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.1 2.1 0 0 0 4 0"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.5 2.9 7.8 7 9.5 4.1-1.7 7-5 7-9.5V6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.200 1.900 7 5.500"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5"/><circle cx="12" cy="17" r=".7" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500"/><circle cx="12" cy="7.800" r=".7" fill="currentColor"/>',
};

function parse(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild;
}

export function icon(name, size = 16) {
  return parse(`<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? P.info}</svg>`);
}

let uid = 0;
export function robot() {
  const id = `rb${++uid}`;
  return parse(`<svg class="robot" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <radialGradient id="${id}a" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="currentColor" stop-opacity=".95"/><stop offset=".55" stop-color="currentColor" stop-opacity=".45"/><stop offset="1" stop-color="#0a1226" stop-opacity=".9"/></radialGradient>
      <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <filter id="${id}g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
    </defs>
    <rect x="12" y="42" width="11" height="18" rx="5.5" fill="url(#${id}a)"/>
    <rect x="77" y="42" width="11" height="18" rx="5.5" fill="url(#${id}a)"/>
    <rect x="20" y="22" width="60" height="56" rx="26" fill="url(#${id}a)"/>
    <rect x="20" y="22" width="60" height="56" rx="26" fill="url(#${id}b)"/>
    <rect x="28" y="38" width="44" height="27" rx="13.5" fill="#040a18"/>
    <g fill="currentColor" filter="url(#${id}g)" opacity=".9"><ellipse cx="40.500" cy="51.500" rx="4.600" ry="6"/><ellipse cx="59.500" cy="51.500" rx="4.600" ry="6"/></g>
    <g fill="#eafcff"><ellipse cx="40.500" cy="51.500" rx="3.400" ry="4.800"/><ellipse cx="59.500" cy="51.500" rx="3.400" ry="4.800"/></g>
  </svg>`);
}

export function brain() {
  return parse(`<svg class="brain" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M48 24c-5-5-14-3-16 4-7 0-11 7-8 13-5 4-5 12 1 15-2 7 4 13 11 11 2 6 10 7 12 1z"/>
    <path d="M52 24c5-5 14-3 16 4 7 0 11 7 8 13 5 4 5 12-1 15 2 7-4 13-11 11-2 6-10 7-12 1z"/>
    <path d="M50 26v46" opacity=".5"/>
    <g opacity=".9"><path d="M34 36l8 6-6 9 9 6M66 36l-8 6 6 9-9 6M42 42h16M36 51h-8M64 51h8M45 57l5 6 5-6"/></g>
    <g fill="#e8f0ff" stroke="none"><circle cx="34" cy="36" r="2.300"/><circle cx="42" cy="42" r="2.300"/><circle cx="36" cy="51" r="2.300"/><circle cx="45" cy="57" r="2.300"/><circle cx="66" cy="36" r="2.300"/><circle cx="58" cy="42" r="2.300"/><circle cx="64" cy="51" r="2.300"/><circle cx="55" cy="57" r="2.300"/><circle cx="50" cy="63" r="2.300"/></g>
  </svg>`);
}
