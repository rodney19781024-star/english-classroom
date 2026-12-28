const $ = (id) => document.getElementById(id);
const icons = {
  book: 'M12 6Q6 2 2 5V19Q6 16 12 20Q18 16 22 19V5Q18 2 12 6V20',
  next: 'M9 5L16 12L9 19',
  prev: 'M15 5L8 12L15 19',
  sound: 'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19',
  moon: 'M20 15A9 9 0 0 1 9 3A9 9 0 1 0 20 15Z',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18V22',
  off: 'M3 3L21 21M9 5Q11 0 15 4V12M5 11Q5 19 15 18M12 18V22M19 11L18 14M9 10V13L12 15',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12',
  quiz: 'M5 3H19V21H5ZM9 8H15M9 12H15M9 16H12',
  check: 'M4 12L10 18L20 6',
  hand: 'M6 13V5Q7 3 9 5V11V3Q10 1 12 3V11V4Q14 2 15 4V12V6Q18 4 18 7V15Q18 22 11 22Q7 22 3 13Q3 10 6 13Z',
  people: 'M3 20Q3 14 10 14T17 20M6 7A4 4 0 1 0 14 7A4 4 0 1 0 6 7M17 4Q23 8 17 11M19 15L22 19',
};
const icon = (k, size = 19) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>';
const btn = (key, label, cls = '', ic = '', attrs = '') =>
  '<button type="button" data-action="' +
  key +
  '" class="' +
  cls +
  '" ' +
  attrs +
  '>' +
  (ic ? icon(ic) : '') +
  label +
  '</button>';
