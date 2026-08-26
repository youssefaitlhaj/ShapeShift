/**
 * Measurement diagrams, drawn here rather than sourced.
 *
 * Diagrams of this kind found online are almost always copyrighted stock
 * illustration, so these are original line drawings. Being inline SVG also means
 * they need no network request, inherit the theme's ink colours, and stay sharp
 * at any size.
 *
 * The visual grammar is the same in every one: the body is drawn in a recessive
 * stroke, and the tape sits on top at full strength with its front arc solid and
 * its back arc dashed -- so it reads as wrapping around the body rather than
 * lying across it. Everything is achromatic, keeping to the rule that colour in
 * this app means data.
 */

const BODY = { stroke: "var(--ink-3)", strokeWidth: 1.4, fill: "none" } as const;
const TAPE = { stroke: "var(--ink)", strokeWidth: 2, fill: "none" } as const;
const TAPE_BACK = { ...TAPE, strokeDasharray: "3 3", strokeOpacity: 0.5 } as const;

/** Tape drawn around a limb or torso at a given height. */
function Tape({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  return (
    <>
      {/* Back half, hidden behind the body. */}
      <path d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} {...TAPE_BACK} />
      {/* Front half. */}
      <path d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`} {...TAPE} />
    </>
  );
}

/**
 * Torso drawings need the full width; a limb occupies a narrow column of it.
 * Cropping the viewBox to what is actually drawn lets a limb fill the panel
 * instead of floating in empty space.
 */
function Figure({ children, width = 90 }: { children: React.ReactNode; width?: number }) {
  return (
    <svg viewBox={`0 0 ${width} 104`} width="100%" height="112" role="img" aria-hidden="true">
      {children}
    </svg>
  );
}

/** Head, torso and arms — shared by every torso-level site. */
function Torso({ waist = 28 }: { waist?: number }) {
  return (
    <>
      <circle cx="45" cy="14" r="8.5" {...BODY} />
      <path d="M45 22.5v6" {...BODY} />
      {/* Shoulders, chest, taper to waist, then hips. */}
      <path
        d={`M31 34 Q45 27 59 34 L62 50 Q62 58 ${45 + waist / 2} 64 L${45 + waist / 2} 78 Q45 84 ${45 - waist / 2} 78 L${45 - waist / 2} 64 Q28 58 28 50 Z`}
        {...BODY}
      />
      {/* Arms, relaxed at the sides — the posture every protocol assumes. */}
      <path d="M31 34 L22 52 L21 70" {...BODY} strokeLinecap="round" />
      <path d="M59 34 L68 52 L69 70" {...BODY} strokeLinecap="round" />
    </>
  );
}

export function NeckDiagram() {
  return (
    <Figure>
      <Torso />
      <Tape cx={45} cy={26} rx={7.5} ry={3} />
    </Figure>
  );
}

export function ChestDiagram() {
  return (
    <Figure>
      <Torso />
      <Tape cx={45} cy={42} rx={16} ry={4.5} />
    </Figure>
  );
}

export function ShouldersDiagram() {
  return (
    <Figure>
      <Torso />
      <Tape cx={45} cy={34} rx={17} ry={4.5} />
    </Figure>
  );
}

/** Men: at the navel. The tape is level, which is the part people get wrong. */
export function WaistNavelDiagram() {
  return (
    <Figure>
      <Torso />
      <Tape cx={45} cy={60} rx={14} ry={4} />
      <circle cx="45" cy="60" r="1.2" fill="var(--ink-3)" />
    </Figure>
  );
}

/** Women: at the narrowest point, which sits above the navel. */
export function WaistNarrowestDiagram() {
  return (
    <Figure>
      <Torso waist={22} />
      <Tape cx={45} cy={58} rx={11.5} ry={3.5} />
      {/* Arrows marking the pinch of the natural waist. */}
      <path d="M26 58h4M60 58h4" {...BODY} strokeLinecap="round" />
    </Figure>
  );
}

export function HipDiagram() {
  return (
    <Figure>
      <Torso />
      <Tape cx={45} cy={77} rx={15} ry={4.2} />
    </Figure>
  );
}

/** A limb with end markers and the tape at the midpoint between them. */
function Limb({
  label,
  topY,
  bottomY,
  tapeY,
  rx,
}: {
  label: [string, string];
  topY: number;
  bottomY: number;
  tapeY: number;
  rx: number;
}) {
  return (
    <Figure width={66}>
      <path
        d={`M35 ${topY} Q30 ${(topY + bottomY) / 2} 36 ${bottomY} L54 ${bottomY} Q60 ${(topY + bottomY) / 2} 55 ${topY} Z`}
        {...BODY}
      />
      {/* The two landmarks the midpoint is measured between. */}
      <path d={`M28 ${topY}h34`} {...BODY} strokeDasharray="2 3" />
      <path d={`M28 ${bottomY}h34`} {...BODY} strokeDasharray="2 3" />
      <text x="8" y={topY + 3} fontSize="7" fill="var(--ink-3)" fontFamily="var(--mono)">
        {label[0]}
      </text>
      <text x="8" y={bottomY + 3} fontSize="7" fill="var(--ink-3)" fontFamily="var(--mono)">
        {label[1]}
      </text>
      <Tape cx={45} cy={tapeY} rx={rx} ry={3.2} />
    </Figure>
  );
}

export function ArmDiagram() {
  return <Limb label={["A", "B"]} topY={22} bottomY={82} tapeY={52} rx={11} />;
}

export function ThighDiagram() {
  return <Limb label={["A", "B"]} topY={20} bottomY={84} tapeY={52} rx={13} />;
}

export function CalfDiagram() {
  return (
    <Figure width={70}>
      <path d="M36 18 Q26 44 34 62 L36 88 L54 88 L56 62 Q64 44 54 18 Z" {...BODY} />
      <Tape cx={45} cy={44} rx={14} ry={3.6} />
    </Figure>
  );
}
