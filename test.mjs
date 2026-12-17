import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { EXAMPLE, parseLinks, parseRows, createSvg, filename } from './dist/qr.mjs';
const require = createRequire(import.meta.url);
globalThis.qrcode = require('./dist/vendor/qrcode.js');
const { zipSync, unzipSync, strToU8, strFromU8 } = require('./dist/vendor/fflate.js');

assert.deepEqual(parseLinks(`\n${EXAMPLE}\r\n\nhttps://example.com/?a=1&b=2\n`, true), [EXAMPLE, 'https://example.com/?a=1&b=2']);
for (const value of ['', 'javascript:alert(1)', 'https://', 'https://example.com/a b', 'just text']) assert.throws(() => parseLinks(value, false));
assert.throws(() => parseLinks(`${EXAMPLE}\n${EXAMPLE}`, false));
assert.throws(() => parseLinks(Array(101).fill(EXAMPLE).join('\n'), true));
const batchRows = parseRows(`${EXAMPLE} | Меню | 1\n\n${EXAMPLE}\tСтол 2\n${EXAMPLE}\n${EXAMPLE} |`, true);
assert.deepEqual(batchRows.map(row => row.label), ['Меню | 1', 'Стол 2', undefined, '']);
assert.ok(batchRows.every(row => row.value === EXAMPLE));
const mixed = parseRows(`${EXAMPLE}\n1234\nТекст\nhttps://пример.рф\n0012`, true);
assert.deepEqual(mixed.map(row => row.isText), [false, true, true, false, true]);
assert.deepEqual(parseRows('1234\r\n\n0012\n1234', true).map(row => row.value), ['1234', '0012', '1234']);
assert.equal(parseRows('Привет\nмир', false)[0].value, 'Привет\nмир');
for (const value of ['А | Б', 'Стол 1\t001', '0012 | 3456', 'https://', '  Привет  ']) {
  assert.equal(parseRows(value, true)[0].value, value);
}
assert.throws(() => parseRows('я'.repeat(1001), false));
assert.throws(() => parseRows(' \n ', true));
assert.equal(filename('0012', 0, true), '01-0012.svg');
assert.equal(filename('../имя', 1, true), '02-text.svg');
const urls = [EXAMPLE, 'https://example.com', 'https://example.com/?a=1&b=2#section', 'https://пример.рф/каталог?имя=Анна', 'https://example.com/' + 'a'.repeat(300)];
const files = {};
for (const [index, url] of urls.entries()) {
  const svg = createSvg(url);
  assert.match(svg, /fill="#111111"/);
  assert.doesNotMatch(svg, /<image|<script|#fff|background|stroke=/i);
  const transparent = await sharp(Buffer.from(svg)).resize(512, 512).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(transparent.data[3], 0, 'The corner is transparent');
  const { data, info } = await sharp(Buffer.from(svg)).resize(512, 512).flatten({ background: '#ffffff' }).extend({ top: 90, bottom: 90, left: 90, right: 90, background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, url, `Decode ${url}`);
  files[filename(url, index)] = strToU8(svg);
}
for (const style of ['rounded', 'classic', 'circular']) {
  const svg = createSvg(EXAMPLE, style, '#111111');
  const { data, info } = await sharp(Buffer.from(svg)).resize(512, 512).flatten({ background: '#ffffff' }).extend({ top: 90, bottom: 90, left: 90, right: 90, background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, EXAMPLE, `Decode ${style}`);
}
assert.equal(createSvg(EXAMPLE, 'rounded', '#111111', '  '), createSvg(EXAMPLE));
const escaped = createSvg(EXAMPLE, 'rounded', '#111111', 'A & B </text><script>');
assert.match(escaped, /A &amp; B &lt;\/text&gt;&lt;script&gt;/);
assert.doesNotMatch(escaped, /<script/);
for (const style of ['rounded', 'classic', 'circular']) {
  for (const url of [EXAMPLE, 'https://a.co', urls.at(-1), '1234', 'Привет\nмир']) {
    const label = url === '1234' ? url : 'Меню';
    const svg = createSvg(url, style, '#111111', label);
    assert.ok(svg.includes(`>${label}</text>`));
    const { data, info } = await sharp(Buffer.from(svg)).resize(768, 768).flatten({ background: '#ffffff' })
      .extend({ top: 128, bottom: 128, left: 128, right: 128, background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, url, `Decode labeled ${style} QR for ${url}`);
  }
}
for (const length of [1273, 1663, 2000]) {
  const url = 'https://a.co/'.padEnd(length, 'a');
  const svg = createSvg(url, 'rounded', '#111111', 'Меню');
  const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' })
    .extend({ top: 128, bottom: 128, left: 128, right: 128, background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, url, `Decode ${length} bytes`);
}
const white = createSvg(EXAMPLE, 'rounded', '#ffffff');
const whiteImage = await sharp(Buffer.from(white)).resize(512, 512).flatten({ background: '#111111' }).extend({ top: 90, bottom: 90, left: 90, right: 90, background: '#111111' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
assert.equal(jsQR(new Uint8ClampedArray(whiteImage.data), whiteImage.info.width, whiteImage.info.height, { inversionAttempts: 'attemptBoth' })?.data, EXAMPLE, 'Decode white QR on dark background');
assert.match(createSvg(EXAMPLE, 'classic', '#ff0088'), /fill="#ff0088"/);
assert.match(createSvg(EXAMPLE, 'classic', '#ff008880'), /fill="#ff0088" fill-opacity="0.502"/);
assert.throws(() => createSvg(EXAMPLE, 'rounded', 'red'));
const unzipped = unzipSync(zipSync(files));
assert.deepEqual(Object.keys(unzipped), Object.keys(files));
for (const name in files) assert.equal(strFromU8(unzipped[name]), strFromU8(files[name]));
console.log('PASS: SVG decode, transparency, UTF-8, validation, ZIP round-trip, unique filenames.');
