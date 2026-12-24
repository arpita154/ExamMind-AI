import { cn } from '@/lib/utils';

export type PixelArtName =
  | 'heart'
  | 'star'
  | 'coin'
  | 'folder'
  | 'cat'
  | 'pencil'
  | 'book'
  | 'brain'
  | 'moon'
  | 'window'
  | 'notebook'
  | 'clock'
  | 'student'
  | 'ruler'
  | 'paperclip'
  | 'eraser'
  | 'backpack'
  | 'sticky';

interface Art {
  palette: Record<string, string>;
  rows: string[];
}

/**
 * Tiny hand-made pixel sprites drawn as SVG rects (crisp edges, no assets).
 * Purely decorative unless the caller supplies a label.
 */
const ART: Record<PixelArtName, Art> = {
  heart: {
    palette: { r: '#e85d3d', d: '#c74326', w: '#ffe9e1' },
    rows: [
      '.rr.rr.',
      'rrrrrrr',
      'rrrrrrr',
      'rrrrrrr',
      '.rrrrr.',
      '..rrr..',
      '...r...',
    ],
  },
  star: {
    palette: { y: '#f2b134', o: '#d4921c', w: '#fff3cf' },
    rows: [
      '...y...',
      '..yyy..',
      'yyyyyyy',
      '.yyyyy.',
      '..yyy..',
      '.yy.yy.',
      '.y...y.',
    ],
  },
  coin: {
    palette: { y: '#f2b134', o: '#c9861b', w: '#ffe9a8' },
    rows: [
      '..ooo..',
      '.oyyyo.',
      'oywwyyo',
      'oywyyyo',
      'oyyyyyo',
      '.oyyyo.',
      '..ooo..',
    ],
  },
  folder: {
    palette: { y: '#f0b45c', o: '#d08d33', d: '#a86a1f', w: '#ffe6bb' },
    rows: [
      '.ooo.....',
      'oyyyo....',
      'oyyyyoooo',
      'oyyyyyyyo',
      'oywyyyyyo',
      'oyyyyyyyo',
      'ooooooooo',
    ],
  },
  cat: {
    palette: { k: '#3b2a20', p: '#f6b8a8', w: '#fff6ea', e: '#2f9e7a' },
    rows: [
      '.k...k.',
      '.kk.kk.',
      'kkkkkkk',
      'kekkkek',
      'kkkpkkk',
      'kkkkkkk',
      '.kkkkk.',
      '.k.k.k.',
    ],
  },
  pencil: {
    palette: { y: '#f2b134', p: '#f6b8a8', k: '#3b2a20', e: '#e85d3d' },
    rows: [
      '.....ee',
      '....eey',
      '...yyy.',
      '..yyy..',
      '.yyy...',
      'kyy....',
      'kk.....',
      'k......',
    ],
  },
  book: {
    palette: { b: '#5b8f7a', d: '#3f6b5a', w: '#fff6ea', o: '#e8a04a' },
    rows: [
      'bbbbbbbb',
      'bwwwwwwb',
      'bwdddwwb',
      'bwwwwwwb',
      'bwdddwwb',
      'bwwwwwwb',
      'bbbbbbbb',
      '.o....o.',
    ],
  },
  brain: {
    palette: { p: '#d98aa0', d: '#b96a83', w: '#ffe6ec' },
    rows: [
      '..pppp..',
      '.pwpppp.',
      'pwwppppp',
      'pwpppwpp',
      'ppppwwpp',
      '.pppppp.',
      '..pppp..',
      '...pp...',
    ],
  },
  moon: {
    palette: { y: '#f6d77a', o: '#dcae4a', w: '#fff6ea' },
    rows: [
      '...yyyy..',
      '..yyyyy..',
      '.yyyoo...',
      '.yyoo....',
      'yyoo.....',
      '.yyoo....',
      '.yyyoo...',
      '..yyyyy..',
      '...yyyy..',
    ],
  },
  window: {
    palette: {
      f: '#c98f5a',
      d: '#8a5a3c',
      n: '#2b3554',
      l: '#3f4d75',
      y: '#f6d77a',
      s: '#fff6ea',
    },
    rows: [
      '...fffff...',
      '..fdddddf..',
      '.fnnnnnnnf.',
      '.fnnyynnnf.',
      'fnnnyyynnnf',
      'fnnnyynnnnf',
      'fnsnnnnnnnf',
      'fnnnnnnnnnf',
      'fnnnnnnnnlf',
      '.fdddddddf.',
      '..fffffff..',
    ],
  },
  notebook: {
    palette: { k: '#3b2a20', c: '#e4573d', w: '#fff6ea', l: '#9fb0c2', y: '#f2b134' },
    rows: [
      '.k.k.k.k.',
      'ccccccccc',
      'cwwwwwwwc',
      'cwlllllwc',
      'cwwwwwwwc',
      'cwlllllwc',
      'cwwwwwwwc',
      'cwyyyyywc',
      'ccccccccc',
    ],
  },
  clock: {
    palette: { r: '#e4573d', d: '#c74326', w: '#fff6ea', k: '#3b2a20', y: '#f2b134' },
    rows: [
      '.y.....y.',
      '..rrrrr..',
      '.rrwkwrr.',
      'rrwwkwwrr',
      'rrwwkkwrr',
      'rrwwwwwrr',
      '.rrwwwrr.',
      '..rrrrr..',
      '.r.....r.',
    ],
  },
  student: {
    palette: { k: '#3b2a20', s: '#f6c9a8', e: '#3b2a20', w: '#5b8f7a', r: '#e4573d' },
    rows: [
      '..kkkkk..',
      '.kkkkkkk.',
      '.ksssssk.',
      '.ksesesk.',
      '.ksssssk.',
      '..sssss..',
      '.wwwwwww.',
      'wwwrrrwww',
      'wwwwwwwww',
    ],
  },
  ruler: {
    palette: { y: '#f2b134', o: '#c9861b', k: '#3b2a20' },
    rows: [
      'ooooooooo',
      'oykykykyo',
      'oyyyyyyyo',
      'oyyyyyyyo',
      'ooooooooo',
    ],
  },
  paperclip: {
    palette: { g: '#8fa1b3', l: '#c9d3dc' },
    rows: [
      '..ggg..',
      '.g...g.',
      '.g.g.g.',
      '.g.g.g.',
      '.g.g.g.',
      '.g.g.g.',
      '.g.g.g.',
      '.g.gg..',
      '..g....',
    ],
  },
  eraser: {
    palette: { p: '#f29a8a', d: '#d97a6b', w: '#fff6ea', b: '#6fa8dc' },
    rows: [
      '...ppppp.',
      '..ppwwwwp',
      '.pppwwwwp',
      'bppppwwpp',
      'bbppppppd',
      'bbbppppd.',
      '.bbddd...',
    ],
  },
  backpack: {
    palette: { b: '#5b8f7a', d: '#3f6b5a', y: '#f2b134', w: '#fff6ea' },
    rows: [
      '..bbbbb..',
      '.bdddddb.',
      '.bb...bb.',
      'bbbbbbbbb',
      'bbbyyybbb',
      'bbbbbbbbb',
      'bbdddddbb',
      'bbdwwwdbb',
      '.bbbbbbb.',
    ],
  },
  sticky: {
    palette: { y: '#ffe08a', l: '#c9a23f', c: '#e4573d' },
    rows: [
      '...cc...',
      'yyyyyyyy',
      'ylllllly',
      'yyyyyyyy',
      'ylllllly',
      'yyyyyyyy',
      'ylllllly',
      '.yyyyyy.',
    ],
  },
};

export function PixelSticker({
  art,
  size = 28,
  className,
  label,
}: {
  art: PixelArtName;
  size?: number;
  className?: string;
  label?: string;
}) {
  const { palette, rows } = ART[art];
  const width = Math.max(...rows.map((row) => row.length));
  return (
    <svg
      viewBox={`0 0 ${width} ${rows.length}`}
      width={size}
      height={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      shapeRendering="crispEdges"
      className={cn('pixelated shrink-0', className)}
    >
      {rows.flatMap((row, y) =>
        row.split('').map((cell, x) =>
          cell === '.' ? null : (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={palette[cell] ?? '#000'} />
          )
        )
      )}
    </svg>
  );
}
