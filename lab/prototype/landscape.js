function landscape() {
  const colors = [
    ['#ffbf4b', '#94c5db', '#5e9fc3', '#247d85', '#0d5464'],
    ['#ff9c5d', '#f4ca9e', '#cf9085', '#97749c', '#525d8c'],
    ['#ffdf8a', '#90c8d5', '#65b4cb', '#477caa', '#234d80'],
    ['#ffcb6c', '#b3d49b', '#65ae9c', '#218875', '#0c595b'],
    ['#ffbc5c', '#b8c2e9', '#899cd9', '#5979bd', '#2c4986'],
  ][pos];
  const [sun, far, mid, near, deep] = colors;
  let trees = '';
  for (const [x, y, h] of [
    [38, 343, 75],
    [86, 328, 112],
    [111, 337, 60],
    [159, 348, 77],
    [358, 325, 81],
    [402, 311, 130],
    [440, 303, 77],
    [466, 312, 158],
    [488, 290, 90],
  ]) {
    trees +=
      '<path transform="translate(' +
      x +
      ' ' +
      y +
      ') scale(' +
      h / 100 +
      ')" fill="' +
      deep +
      '" d="M-4 4V-12H-25L-13 -37H-21L-9 -61H-15L0 -100L16 -61H10L22 -37H14L27 -12H4V4Z"/>';
  }
  return `<svg class="art" viewBox="0 0 500 360" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
<circle cx="${340 - pos * 29}" cy="102" r="56" fill="${sun}"/>
<path fill="#ffffffba" d="M42 115Q45 96 68 98Q91 51 126 94Q152 90 158 115ZM371 67Q375 56 387 55Q402 20 430 51Q447 46 454 67Z"/>
<path fill="${far}" d="M12 276L133 144L171 185L261 77L335 167L398 123L510 245V360H0Z"/>
<path fill="white" d="M187 165L261 77L325 155L283 132L268 144L247 124L226 147L220 138Z"/>
<path fill="${mid}" d="M43 312L194 184L232 209L329 135L443 229L501 195V360H0Z"/>
<path fill="#a2deed" d="M92 270H501V360H92Z"/><path d="M204 287H321M247 301H352M295 279H405" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
<path fill="${near}" d="M0 360Q15 229 179 256L269 283Q171 292 311 315Q420 256 500 239V360Z"/>
<path fill="${deep}" d="M0 360Q90 287 233 338Q319 345 501 276V360Z"/>${trees}
<path fill="#ffdc90" d="M196 360Q344 329 216 309Q155 300 238 277Q182 304 230 304Q399 321 303 361Z"/>
<g stroke="#274461" stroke-width="3" fill="none" stroke-linecap="round"><path d="M111 51Q119 49 126 59Q133 50 141 54M153 32Q159 32 163 38Q169 33 175 35"/></g>
<g transform="translate(${[174, 205, 304, 128, 257][pos]},${[219, 221, 265, 206, 273][pos]})"><path stroke="#26475c" stroke-width="4" d="M0 51V-25"/><path fill="#f36935" d="M2 -23L48 -11L2 4Z"/></g></svg>`;
}
