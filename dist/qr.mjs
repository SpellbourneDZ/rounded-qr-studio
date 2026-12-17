export const EXAMPLE = 'https://chelyabinsk.mehotel.ru/merooms/';

function isLink(value) {
  if (!/^https?:\/\//i.test(value) || /\s/.test(value)) return false;
  try { return Boolean(new URL(value).hostname); }
  catch { return false; }
}

export function parseLinks(text, batch) {
  return parseRows(text, batch).map(({ value, isText }) => {
    if (isText) throw new Error('Укажите корректный адрес с https:// или http://.');
    return value;
  });
}

export function parseRows(text, batch) {
  const rows = [];
  const lines = batch ? text.split(/\r?\n/) : [text];
  for (const [index, raw] of lines.entries()) {
    if (!raw.trim()) continue;
    // Only URLs use the legacy two-column syntax. Text may contain tabs or pipes.
    const parts = batch && raw.trimStart().match(/^(\S+)(?:\t| +\|)(.*)$/);
    const labeled = parts && isLink(parts[1]);
    const isText = !labeled && !isLink(raw.trim());
    const value = labeled ? parts[1] : isText ? raw : raw.trim();
    if (new TextEncoder().encode(value).length > 2000) {
      throw new Error(`Строка ${index + 1}: максимум 2000 байт на QR-код.`);
    }
    rows.push({ value, isText, label: labeled ? parts[2].trim() : undefined });
  }
  if (!rows.length) throw new Error('Введите ссылку, текст или число.');
  if (rows.length > 100) throw new Error('За один раз можно создать до 100 QR-кодов.');
  return rows;
}

function centerLabel(text, n, level) {
  // Odd dimensions keep the transparent opening aligned with whole modules.
  const size = n * ({ H: 1, Q: .9, M: .8, L: .6 })[level];
  const width = 2 * Math.floor(size * .18) + 1;
  const height = 2 * Math.floor(size * .075) + 1;
  const ctx = globalThis.document?.createElement('canvas').getContext('2d');
  if (ctx) ctx.font = '800 100px Nunito, Arial, sans-serif';
  const metrics = ctx?.measureText(text);
  const advance = metrics?.width || Array.from(text).length * 100;
  const ascent = metrics?.actualBoundingBoxAscent ?? 72;
  const descent = metrics?.actualBoundingBoxDescent ?? 0;
  const scale = Math.min((width - 1.5) / advance, (height - 1.5) / Math.max(80, ascent + descent));
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return {
    contains: (x, y) => Math.abs(x + .5 - n / 2) < width / 2 && Math.abs(y + .5 - n / 2) < height / 2,
    svg: `<text transform="translate(${n / 2} ${n / 2}) scale(${scale})" y="${(ascent - descent) / 2}" text-anchor="middle" font-family="Nunito, Arial, sans-serif" font-weight="800" font-size="100" letter-spacing="0" xml:space="preserve">${escaped}</text>`
  };
}

// Round only exposed corners, retaining full connections between neighbouring modules.
export function createSvg(data, style = 'rounded', color = '#111111', centerText = '') {
  if (!['rounded', 'classic', 'circular'].includes(style) || !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(color)) throw new Error('Недопустимые настройки QR-кода');
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  const text = centerText.replace(/[\u0000-\u001f\ufffe\uffff]/g, '').trim();
  // Keep labeled codes at version 35 or below for reliable scanning at 1024 px.
  const bytes = new TextEncoder().encode(data).length;
  const level = !text ? 'M' : bytes <= 983 ? 'H' : bytes <= 1283 ? 'Q' : bytes <= 1809 ? 'M' : 'L';
  const qr = qrcode(0, level);
  qr.addData(data, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const finders = [[0, 0], [n - 7, 0], [0, n - 7]];
  const label = text ? centerLabel(text, n, level) : null;
  const dark = (x, y) => x >= 0 && y >= 0 && x < n && y < n && !label?.contains(x, y) && qr.isDark(y, x);
  let paths = '';
  let dots = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!dark(x, y)) continue;
    if (style === 'classic') {
      paths += `M${x} ${y}h1v1h-1z`;
      continue;
    }
    if (finders.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)) continue;
    if (style === 'circular') {
      dots += `<circle cx="${x + .5}" cy="${y + .5}" r=".6"/>`;
      continue;
    }
    const tl = !dark(x - 1, y) && !dark(x, y - 1) ? .32 : 0;
    const tr = !dark(x + 1, y) && !dark(x, y - 1) ? .32 : 0;
    const br = !dark(x + 1, y) && !dark(x, y + 1) ? .32 : 0;
    const bl = !dark(x - 1, y) && !dark(x, y + 1) ? .32 : 0;
    paths += `M${x + tl} ${y}H${x + 1 - tr}Q${x + 1} ${y} ${x + 1} ${y + tr}V${y + 1 - br}Q${x + 1} ${y + 1} ${x + 1 - br} ${y + 1}H${x + bl}Q${x} ${y + 1} ${x} ${y + 1 - bl}V${y + tl}Q${x} ${y} ${x + tl} ${y}Z`;
  }
  const roundRect = (x, y, s, r) => `M${x + r} ${y}H${x + s - r}A${r} ${r} 0 0 1 ${x + s} ${y + r}V${y + s - r}A${r} ${r} 0 0 1 ${x + s - r} ${y + s}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + s - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  const eyes = style === 'classic' ? '' : finders.map(([x, y]) => `<path fill-rule="evenodd" d="${roundRect(x, y, 7, 2.35)}${roundRect(x + 1, y + 1, 5, 1.35)}"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.8"/>`).join('');
  const opacity = color.length === 9 ? ` fill-opacity="${(parseInt(color.slice(7), 16) / 255).toFixed(3)}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 ${n} ${n}" fill="${color.slice(0, 7)}"${opacity}>${style === 'circular' ? dots : `<path d="${paths}"/>`}${eyes}${label?.svg ?? ''}</svg>`;
}

export function filename(value, index, plainText = false) {
  const name = plainText ? (/^\d{1,32}$/.test(value) ? value : 'text') : new URL(value).hostname.replace(/[^a-zA-Z0-9.-]/g, '_');
  return `${String(index + 1).padStart(2, '0')}-${name}.svg`;
}
