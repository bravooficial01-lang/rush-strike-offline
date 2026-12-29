// Miniaturas dos cartões de arena do lobby, embutidas como
// texto (data URI base64) pra publicação no GitHub só com
// arquivos de texto UTF-8: a ferramenta de push não sobe
// .webp binário. Neon/Ferro-Velho/Apocalipse são as imagens
// da v193 reduzidas pra 256x160 (tamanho do cartão na tela);
// a Porto Pirata (v208) é SVG desenhado em texto, mesmo
// tamanho. Pra trocar uma arte, gere o base64/SVG novo e
// cole aqui.

// Arena Neon
export const arenaNeonImg = [
  "data:image/webp;base64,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",
].join("");

// Arena Ferro-Velho
export const arenaFerroVelhoImg = [
  "data:image/webp;base64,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",
  "Ub1mtYlM59KgkXmp3/AAA==",
].join("");

// Arena Apocalipse
export const arenaApocalipseImg = [
  "data:image/webp;base64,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",
  "tOa5DJqilavkVJihYjHcAg0GUUZZuTG7ElOAAAA",
].join("");

// Arena Porto Pirata (v208, no lugar do Faroeste): arte
// desenhada em SVG embutido como texto (data URI), sem
// arquivo binário novo — navio pirata ancorado no cais ao
// luar, azul/dourado, no mesmo tamanho de cartão (256x160).
export const arenaPortoPirataImg =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(`
<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 160'>
<defs>
<linearGradient id='sky' x1='0' y1='0' x2='0' y2='1'>
<stop offset='0' stop-color='#06182e'/><stop offset='.55' stop-color='#0d3560'/><stop offset='1' stop-color='#17608f'/>
</linearGradient>
<linearGradient id='sea' x1='0' y1='0' x2='0' y2='1'>
<stop offset='0' stop-color='#12507e'/><stop offset='1' stop-color='#072a47'/>
</linearGradient>
<linearGradient id='sail' x1='0' y1='0' x2='1' y2='1'>
<stop offset='0' stop-color='#f7efdb'/><stop offset='1' stop-color='#d9c49c'/>
</linearGradient>
<linearGradient id='hull' x1='0' y1='0' x2='0' y2='1'>
<stop offset='0' stop-color='#5a3a1e'/><stop offset='1' stop-color='#241408'/>
</linearGradient>
<radialGradient id='moonGlow' cx='.5' cy='.5' r='.5'>
<stop offset='0' stop-color='#ffe9b0' stop-opacity='.9'/><stop offset='1' stop-color='#f5c04e' stop-opacity='0'/>
</radialGradient>
</defs>
<rect width='256' height='160' fill='url(#sky)'/>
<circle cx='208' cy='30' r='34' fill='url(#moonGlow)'/>
<circle cx='208' cy='30' r='15' fill='#ffefc4'/>
<circle cx='202' cy='25' r='3' fill='#e6cd96'/><circle cx='214' cy='36' r='2.2' fill='#e6cd96'/>
<g fill='#dbeafe'><circle cx='24' cy='18' r='1.4'/><circle cx='58' cy='10' r='1.1'/><circle cx='92' cy='22' r='1.3'/><circle cx='140' cy='12' r='1.1'/><circle cx='170' cy='20' r='1.3'/><circle cx='238' cy='62' r='1.2'/><circle cx='14' cy='44' r='1.1'/></g>
<path d='M0 96 L42 78 L84 92 L128 76 L176 90 L220 80 L256 92 L256 160 L0 160 Z' fill='#0a2745' opacity='.75'/>
<rect y='98' width='256' height='62' fill='url(#sea)'/>
<g stroke='#7dd3fc' stroke-width='2' fill='none' opacity='.5' stroke-linecap='round'>
<path d='M8 112 q10-6 20 0'/><path d='M196 108 q10-6 20 0'/><path d='M222 124 q10-6 20 0'/><path d='M16 130 q10-6 20 0'/><path d='M104 148 q10-6 20 0'/>
</g>
<path d='M188 44 L252 66 L252 84 L188 58 Z' fill='#f5c04e' opacity='.16'/>
<g>
<rect x='176' y='44' width='13' height='58' rx='3' fill='#e8e2d4'/>
<path d='M176 58 h13 M176 76 h13' stroke='#b33a3a' stroke-width='7'/>
<rect x='173' y='36' width='19' height='10' rx='3' fill='#26313e'/>
<circle cx='182.5' cy='41' r='3.4' fill='#ffd97a'/>
<path d='M170 102 h26 l4 8 h-34 Z' fill='#1b2a3a'/>
</g>
<g stroke='#20140a' stroke-width='3' stroke-linecap='round'>
<path d='M104 22 V104'/><path d='M148 34 V104'/>
</g>
<g fill='url(#sail)' stroke='#a68d5f' stroke-width='1.6'>
<path d='M106 28 L138 52 L106 54 Z'/><path d='M102 34 L74 56 L102 58 Z'/>
<path d='M106 60 L142 84 L106 86 Z'/><path d='M102 64 L66 86 L102 88 Z'/>
<path d='M150 42 L176 62 L150 64 Z'/><path d='M146 48 L124 66 L146 68 Z'/>
<path d='M150 70 L180 90 L150 92 Z'/>
</g>
<g stroke='#0f1c2c' stroke-width='1.4' opacity='.8'>
<path d='M104 22 L52 102'/><path d='M104 22 L196 100'/><path d='M148 34 L196 100'/>
</g>
<path d='M104 22 L84 27 L104 34 Z' fill='#101318' stroke='#c9973f' stroke-width='1.2'/>
<g stroke='#f5c04e' stroke-width='1.7' stroke-linecap='round' fill='none'>
<path d='M95 24.5 V31'/><path d='M91.5 27 h7'/><path d='M90.5 29 q.5 3.5 4.5 3.5 q4 0 4.5-3.5'/>
</g>
<path d='M44 100 L204 100 L188 126 L66 126 Z' fill='url(#hull)' stroke='#c9973f' stroke-width='2.4'/>
<path d='M204 100 L222 92 L210 112 Z' fill='#3a2412' stroke='#c9973f' stroke-width='2'/>
<path d='M48 108 H198' stroke='#c9973f' stroke-width='3'/>
<g fill='#ffd97a'><circle cx='76' cy='116' r='3.4'/><circle cx='104' cy='116' r='3.4'/><circle cx='132' cy='116' r='3.4'/><circle cx='160' cy='116' r='3.4'/></g>
<g fill='#14181f'><circle cx='90' cy='104' r='4'/><circle cx='118' cy='104' r='4'/><circle cx='146' cy='104' r='4'/></g>
<rect x='50' y='84' width='30' height='18' rx='3' fill='#4a2c14' stroke='#c9973f' stroke-width='1.8'/>
<rect x='58' y='90' width='6' height='8' fill='#ffd97a'/><rect x='68' y='90' width='6' height='8' fill='#ffd97a'/>
<circle cx='206' cy='96' r='9' fill='#f5c04e' opacity='.35'/><circle cx='206' cy='96' r='3.6' fill='#ffe3a3'/>
<path d='M0 138 L256 130 L256 160 L0 160 Z' fill='#4e3620'/>
<g stroke='#2c1c0e' stroke-width='2.4'><path d='M0 146 L256 138'/><path d='M0 154 L256 147'/><path d='M36 137 L30 160'/><path d='M92 135 L88 160'/><path d='M150 133 L148 160'/><path d='M208 132 L210 160'/></g>
<path d='M0 138 L256 130' stroke='#f5c04e' stroke-width='2.6'/>
<g>
<rect x='14' y='116' width='26' height='24' rx='3' fill='#8a5f31' stroke='#5d3d1e' stroke-width='2.4'/>
<path d='M14 116 L40 140 M40 116 L14 140' stroke='#6e4a24' stroke-width='3'/>
<ellipse cx='52' cy='130' rx='11' ry='13' fill='#8f6535' stroke='#3a3f46' stroke-width='2.6'/>
<path d='M42 124 h20 M42 136 h20' stroke='#3a3f46' stroke-width='2.4'/>
<ellipse cx='226' cy='124' rx='10' ry='12' fill='#8f6535' stroke='#3a3f46' stroke-width='2.6'/>
<path d='M217 118 h18 M217 130 h18' stroke='#3a3f46' stroke-width='2.4'/>
</g>
</svg>`);
