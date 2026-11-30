import { useEffect, useRef, useState } from "react";
import { ArrowDown, ChevronLeft, ChevronRight, Pause, Play, Star } from "lucide-react";
import { cn } from "@/lib/utils";

// The home page story: one organizer in Indore and one brand in Bhopal, told on a
// map of Madhya Pradesh, from "nobody can find each other" to "deal done, trust built".

// ─────────────────────────────
// Map of Madhya Pradesh (simplified outline, real city positions)
// ─────────────────────────────

const VIEW_W = 600;
const VIEW_H = 440;
const PAD = 18;
const LON_MIN = 73.9;
const LON_MAX = 82.95;
const LAT_MIN = 21.0;
const LAT_MAX = 26.95;
// A degree of longitude is shorter than a degree of latitude this far north
const SQUASH = 0.91;
const SCALE = Math.min((VIEW_W - 2 * PAD) / ((LON_MAX - LON_MIN) * SQUASH), (VIEW_H - 2 * PAD) / (LAT_MAX - LAT_MIN));
const OFFSET_X = (VIEW_W - (LON_MAX - LON_MIN) * SQUASH * SCALE) / 2;

const project = ([lon, lat]) => [OFFSET_X + (lon - LON_MIN) * SQUASH * SCALE, PAD + (LAT_MAX - lat) * SCALE];
const fmt = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;

// Border points (longitude, latitude), traced by hand district by district,
// clockwise from Alirajpur in the south-west
const BORDER = [
  // Gujarat, then Rajasthan: Jhabua, Ratlam, the Neemuch–Mandsaur bulge
  [74.05, 21.95], [74.02, 22.35], [74.2, 22.75], [74.35, 23.1], [74.55, 23.3], [74.7, 23.6],
  [74.85, 23.95], [74.65, 24.25], [74.7, 24.6], [75.0, 24.85], [75.35, 24.6], [75.6, 24.85],
  // Jhalawar cutting in, Rajgarh, Guna, the Baran notch, then Sheopur along the Chambal
  [75.9, 24.7], [75.85, 24.3], [76.05, 24.05], [76.35, 24.25], [76.75, 24.3], [76.95, 24.55],
  [77.1, 24.95], [77.4, 25.15], [77.3, 25.4], [76.85, 25.35], [76.45, 25.5], [76.25, 25.85],
  [76.6, 26.1], [77.05, 26.2],
  // Morena and Bhind along the Chambal, the top of the state
  [77.5, 26.4], [77.9, 26.65], [78.3, 26.8], [78.7, 26.87], [79.0, 26.6], [79.1, 26.3],
  // Datia, then UP's Jhansi and Lalitpur reaching deep into MP
  [78.8, 25.95], [78.6, 25.6], [78.4, 25.4], [78.2, 25.05], [78.2, 24.6], [78.4, 24.2],
  [78.6, 24.45], [78.75, 24.9], [78.7, 25.3],
  // Bundelkhand to Rewa along UP
  [79.05, 25.25], [79.35, 25.35], [79.65, 25.2], [80.0, 25.1], [80.35, 25.25], [80.8, 25.2],
  [81.2, 25.15], [81.6, 25.15], [81.95, 25.05],
  // Singrauli corner, then Chhattisgarh down past Amarkantak to Balaghat
  [82.25, 24.75], [82.6, 24.6], [82.82, 24.25], [82.65, 23.85], [82.2, 23.75], [81.95, 23.4],
  [81.95, 23.05], [81.75, 22.65], [81.35, 22.45], [81.2, 22.05], [80.95, 21.85], [80.6, 21.5],
  // Maharashtra along the south: Seoni, Chhindwara, Betul, Burhanpur, Barwani
  [80.25, 21.55], [79.85, 21.6], [79.45, 21.55], [79.0, 21.5], [78.55, 21.55], [78.15, 21.4],
  [77.6, 21.4], [77.2, 21.4], [76.75, 21.15], [76.2, 21.1], [75.8, 21.35], [75.3, 21.45],
  [74.85, 21.6], [74.4, 21.65],
].map(project);

// Real borders follow rivers and hills, so each straight stretch gets a couple of
// small, fixed wiggles. A seeded sequence keeps the shape the same on every visit.
function naturalOutline(points) {
  let seed = 7;
  const wobble = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  const traced = [];
  points.forEach((from, i) => {
    const to = points[(i + 1) % points.length];
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / length, dx / length];
    traced.push(from);
    for (const t of [1 / 3, 2 / 3]) {
      const shift = wobble() * length * 0.22;
      traced.push([from[0] + dx * t + nx * shift, from[1] + dy * t + ny * shift]);
    }
  });
  return `M${traced.map(fmt).join(" L")}Z`;
}

const OUTLINE = naturalOutline(BORDER);

// label side: 1 = right of the dot, -1 = left
const CITIES = {
  gwalior: { name: "Gwalior", at: project([78.18, 26.22]), side: 1 },
  ujjain: { name: "Ujjain", at: project([75.78, 23.18]), side: -1 },
  indore: { name: "Indore", at: project([75.86, 22.72]), side: -1 },
  bhopal: { name: "Bhopal", at: project([77.41, 23.26]), side: 1 },
  sagar: { name: "Sagar", at: project([78.74, 23.84]), side: 1 },
  jabalpur: { name: "Jabalpur", at: project([79.99, 23.18]), side: 1 },
  rewa: { name: "Rewa", at: project([81.3, 24.53]), side: 1 },
};

// Events happening around the state in chapter one
const EVENT_SPOTS = [
  [75.86, 22.72], [77.41, 23.26], [79.99, 23.18], [78.18, 26.22], [75.78, 23.18], [78.74, 23.84],
  [81.3, 24.53], [75.04, 23.33], [78.94, 22.06], [76.35, 21.82], [80.83, 24.6], [80.39, 23.83],
  [77.66, 25.42], [77.72, 22.75], [75.07, 24.07], [76.05, 22.97],
].map(project);

// A curve between two places that bows upwards
function arc(from, to, bend = 0.28) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  let nx = -(y2 - y1);
  let ny = x2 - x1;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const control = [(x1 + x2) / 2 + nx * bend, (y1 + y2) / 2 + ny * bend];
  return { d: `M${fmt(from)} Q${fmt(control)} ${fmt(to)}`, mid: [(x1 + 2 * control[0] + x2) / 4, (y1 + 2 * control[1] + y2) / 4] };
}

const DEAL_ARC = arc(CITIES.bhopal.at, CITIES.indore.at);

const NETWORK_ARCS = [
  arc(CITIES.gwalior.at, CITIES.bhopal.at),
  arc(CITIES.jabalpur.at, CITIES.rewa.at),
  arc(CITIES.ujjain.at, CITIES.sagar.at),
  arc(CITIES.indore.at, CITIES.jabalpur.at, 0.18),
  arc(CITIES.sagar.at, CITIES.gwalior.at),
];

// The crowd on event day, spread around Indore on a sunflower spiral
const CROWD = Array.from({ length: 70 }, (_, i) => {
  const radius = 5 + Math.sqrt(i) * 3.3;
  const angle = i * 2.39996;
  return [CITIES.indore.at[0] + Math.cos(angle) * radius, CITIES.indore.at[1] + Math.sin(angle) * radius];
});

// ─────────────────────────────
// The story
// ─────────────────────────────

const CHAPTERS = [
  {
    title: "Madhya Pradesh is full of events",
    text: "College fests in Bhopal, food festivals in Indore, concerts in Jabalpur. Brands want to be there too, but organizers and sponsors rarely find each other.",
    ms: 4200,
  },
  {
    title: "Priya is planning a food festival in Indore",
    text: "She expects 8,000 people on 18 January and needs ₹45,000 in sponsorship. She lists the event on SponsorWise in a few minutes.",
    ms: 4000,
  },
  {
    title: "Fizzora, a drinks brand in Bhopal, wants big crowds",
    text: "Their team filters events by city and category. Indore Food Festival shows up straight away.",
    ms: 3800,
  },
  {
    title: "Before spending a rupee, the AI checks the deal",
    text: "It estimates the turnout, how well the brand fits the crowd, the cost per person and the chance the deal works out.",
    ms: 4200,
  },
  {
    title: "They negotiate in one place",
    text: "Fizzora offers ₹40,000 and asks for a stall near the stage. Priya counters at ₹45,000. Every offer and message stays on the same page.",
    ms: 4600,
  },
  {
    title: "Deal agreed",
    text: "Fizzora accepts ₹45,000. The event is now sponsored, so other brands stop seeing it.",
    ms: 3400,
  },
  {
    title: "Event day",
    text: "Thousands turn up in Indore, and Fizzora's stall near the main stage is busy all evening.",
    ms: 3800,
  },
  {
    title: "Trust that carries forward",
    text: "Both sides confirm the sponsorship and rate each other. Good ratings make the next deal easier, for Priya, for Fizzora, and for events across all of MP.",
    ms: 5000,
  },
];

// Chapter 5: each offer travels along the map line as its chat message appears (ms into the chapter)
const NEGOTIATION = [
  { price: "₹40,000", at: 150, fromSponsor: true, message: "₹40,000, with a stall near the stage?" },
  { price: "₹45,000", at: 1350, fromSponsor: false, message: "₹45,000 and the stall is yours." },
  { price: "Deal ✓", at: 2550, fromSponsor: true, message: "Deal. Accepting ₹45,000." },
];
const BUBBLE_TRAVEL_MS = 1000;

// Chapter 8: when the network lines across MP start drawing
const NETWORK_START_MS = 900;

const MARIGOLD = "#F2A31B";

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// ─────────────────────────────
// Map layers
// ─────────────────────────────

function NamePill({ at, label, below }) {
  const width = label.length * 7.4 + 18;
  const [x, y] = [at[0] - width / 2, below ? at[1] + 14 : at[1] - 38];
  return (
    <g className="story-dot">
      <rect x={x} y={y} width={width} height={24} rx={12} fill={MARIGOLD} />
      <text x={at[0]} y={y + 16.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#132B2C">{label}</text>
    </g>
  );
}

function City({ city, highlight }) {
  const [x, y] = city.at;
  return (
    <g>
      {highlight ? <circle cx={x} cy={y} r={6} fill={MARIGOLD} className="story-anim story-pulse" /> : null}
      <circle cx={x} cy={y} r={highlight ? 6 : 3.5} fill={highlight ? MARIGOLD : "rgba(255,255,255,0.75)"} className="transition-all duration-500" />
      <text
        x={x + city.side * 9}
        y={y + 4.5}
        textAnchor={city.side > 0 ? "start" : "end"}
        fontSize="13"
        fontWeight={highlight ? 700 : 500}
        fill={highlight ? "#FFFFFF" : "rgba(255,255,255,0.6)"}
      >
        {city.name}
      </text>
    </g>
  );
}

// A ring that keeps spreading out from a place, like a ping
function Ripple({ at, delay = 0, color = MARIGOLD }) {
  return (
    <circle
      cx={at[0]}
      cy={at[1]}
      r={6}
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      vectorEffect="non-scaling-stroke"
      className="story-anim story-ripple"
      style={{ animationDelay: `${delay}ms` }}
    />
  );
}

// Where the map keeps pinging in each chapter, so it never sits still
function ripplesFor(chapter) {
  const { indore, bhopal, gwalior, jabalpur, rewa, sagar, ujjain } = CITIES;
  if (chapter === 0 || chapter === 7) {
    return [indore, jabalpur, gwalior, bhopal, rewa, ujjain, sagar].map((city, i) => ({ at: city.at, delay: i * 340 }));
  }
  if (chapter === 1) return [{ at: indore.at, delay: 0 }, { at: indore.at, delay: 1200 }];
  if (chapter === 2) return [{ at: bhopal.at, delay: 0 }, { at: bhopal.at, delay: 1200 }];
  if (chapter === 6) return [0, 800, 1600].map((delay) => ({ at: indore.at, delay }));
  return [];
}

function DealArc({ chapter }) {
  if (chapter < 2) return null;
  const searching = chapter === 2 || chapter === 3;
  const agreed = chapter >= 5;
  return (
    <g>
      <path
        d={DEAL_ARC.d}
        fill="none"
        stroke={agreed ? MARIGOLD : "rgba(255,255,255,0.55)"}
        strokeWidth={agreed ? 3 : 2}
        strokeLinecap="round"
        className={cn("transition-all duration-500", searching && "story-anim story-march")}
      />
      {/* Once they're talking, something is always flowing between them */}
      {chapter >= 4 ? (
        <path
          d={DEAL_ARC.d}
          fill="none"
          stroke={agreed ? "#FFF3D6" : "#FFFFFF"}
          strokeOpacity="0.85"
          strokeWidth={agreed ? 3 : 2}
          strokeLinecap="round"
          className="story-anim story-flow"
        />
      ) : null}
    </g>
  );
}

// Things that travel along the Bhopal–Indore line. In its own <svg>, remounted each
// chapter, so the movements start when the chapter does.
function Travellers({ chapter }) {
  if (chapter === 2) {
    return (
      <circle r="5" fill={MARIGOLD}>
        <animateMotion dur="1.2s" repeatCount="indefinite" path={DEAL_ARC.d} />
      </circle>
    );
  }
  if (chapter === 3) {
    // The AI weighing up both sides: data flowing each way
    return ["0;1", "1;0"].map((keyPoints, i) => (
      <circle key={keyPoints} r="4" fill={i ? "#FFFFFF" : MARIGOLD}>
        <animateMotion dur="1.4s" begin={`${i * 0.7}s`} repeatCount="indefinite" path={DEAL_ARC.d} keyPoints={keyPoints} keyTimes="0;1" calcMode="linear" />
      </circle>
    ));
  }
  if (chapter !== 4) return null;

  return NEGOTIATION.map(({ price, at, fromSponsor }) => {
    const begin = at / 1000;
    return (
      <g key={price} opacity="0">
        <rect x={-34} y={-13} width={68} height={26} rx={13} fill="#FFFFFF" />
        <text y={5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0F4C4F">{price}</text>
        <set attributeName="opacity" to="1" begin={`${begin}s`} />
        <animateMotion
          dur={`${BUBBLE_TRAVEL_MS / 1000}s`}
          begin={`${begin}s`}
          fill="freeze"
          path={DEAL_ARC.d}
          keyPoints={fromSponsor ? "0;1" : "1;0"}
          keyTimes="0;1"
          keySplines="0.4 0 0.2 1"
          calcMode="spline"
        />
        <set attributeName="opacity" to="0" begin={`${begin + BUBBLE_TRAVEL_MS / 1000 + 0.15}s`} />
      </g>
    );
  });
}

function MpMap({ chapter, reducedMotion }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="block h-auto w-full font-sans" aria-hidden="true">
        <path d={OUTLINE} pathLength="1" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" strokeLinejoin="round" className="story-anim story-draw" />
        <text x={14} y={VIEW_H - 12} fontSize="12" letterSpacing="2" fill="rgba(255,255,255,0.35)">MADHYA PRADESH</text>

        {/* Events everywhere, twinkling. The rest of the state dims while we follow one deal */}
        <g opacity={chapter === 0 ? 1 : chapter === 7 ? 0.75 : 0.25} className="transition-opacity duration-700">
          {EVENT_SPOTS.map(([x, y], i) => {
            const pop = 150 + i * 60;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={chapter === 0 ? 5 : 3}
                fill={MARIGOLD}
                className="story-anim story-twinkle transition-all duration-700"
                style={{ animationDelay: `${pop}ms, ${pop + 450 + (i % 5) * 320}ms` }}
              />
            );
          })}
        </g>

        {ripplesFor(chapter).map((ripple, i) => (
          <Ripple key={`${chapter}-${i}`} at={ripple.at} delay={ripple.delay} />
        ))}

        {chapter === 7
          ? NETWORK_ARCS.map((link, i) => (
              <g key={i}>
                <path
                  d={link.d}
                  pathLength="1"
                  fill="none"
                  stroke={MARIGOLD}
                  strokeOpacity="0.75"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="story-anim story-draw-line"
                  style={{ animationDelay: `${NETWORK_START_MS + i * 250}ms` }}
                />
                {/* Then each new connection keeps buzzing */}
                <path
                  d={link.d}
                  fill="none"
                  stroke="#FFF3D6"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="story-anim story-flow story-flow-late"
                  style={{ animationDelay: `${NETWORK_START_MS + i * 250 + 700}ms` }}
                />
              </g>
            ))
          : null}

        <DealArc chapter={chapter} />

        {chapter === 6
          ? CROWD.map(([x, y], i) => (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={2.2}
                fill="#FFFFFF"
                className="story-anim story-twinkle"
                style={{ animationDelay: `${i * 14}ms, ${i * 14 + 450 + (i % 7) * 160}ms` }}
              />
            ))
          : null}

        {Object.entries(CITIES).map(([id, city]) => (
          <City key={id} city={city} highlight={(id === "indore" && chapter >= 1) || (id === "bhopal" && chapter >= 2)} />
        ))}

        {chapter >= 1 ? <NamePill at={CITIES.indore.at} label="Priya" below /> : null}
        {chapter >= 2 ? <NamePill at={CITIES.bhopal.at} label="Fizzora" /> : null}

        {chapter === 5 ? <Ripple at={DEAL_ARC.mid} delay={400} /> : null}
        {chapter === 5 ? (
          <g className="story-dot">
            <circle cx={DEAL_ARC.mid[0]} cy={DEAL_ARC.mid[1]} r={17} fill={MARIGOLD} />
            <path
              d={`M${DEAL_ARC.mid[0] - 7} ${DEAL_ARC.mid[1]} l5 5 l9 -10`}
              fill="none"
              stroke="#132B2C"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}
      </svg>

      {reducedMotion ? null : (
        <svg key={chapter} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="pointer-events-none absolute inset-0 h-full w-full font-sans" aria-hidden="true">
          <Travellers chapter={chapter} />
        </svg>
      )}
    </div>
  );
}

// ─────────────────────────────
// Cards on the map
// ─────────────────────────────

function Stars({ count, label }) {
  return (
    <div className="mt-2 flex items-center gap-1.5">
      <span className="flex">
        {Array.from({ length: 5 }, (_, i) => (
          <Star key={i} className={cn("h-3.5 w-3.5", i < count ? "fill-marigold text-marigold" : "text-line")} aria-hidden="true" />
        ))}
      </span>
      <span className="text-[11px] text-ink-faint">{label}</span>
    </div>
  );
}

function Card({ className = "", children }) {
  return <div className={cn("rounded-2xl bg-white p-3 text-ink shadow-lift sm:p-3.5", className)}>{children}</div>;
}

function Who({ initial, name, role, tone }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg font-display text-sm font-bold", tone)}>{initial}</span>
      <div className="min-w-0 leading-tight">
        <div className="truncate text-sm font-semibold">{name}</div>
        <div className="text-[11px] text-ink-faint">{role}</div>
      </div>
    </div>
  );
}

function Chip({ children, tone = "bg-sand text-ink-soft" }) {
  return <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", tone)}>{children}</span>;
}

function OrganizerCard({ chapter }) {
  const sponsored = chapter >= 5;
  return (
    <Card>
      <Who initial="P" name="Priya" role="Organizer · Indore" tone="bg-marigold-soft text-marigold-strong" />
      <div className="mt-2.5 text-sm font-semibold">Indore Food Festival</div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <Chip>18 Jan</Chip>
        <Chip>8,000 people</Chip>
        <Chip>Needs ₹45,000</Chip>
      </div>
      <div className="mt-2">
        {sponsored ? <Chip tone="bg-good-soft text-good">Sponsored by Fizzora ✓</Chip> : <Chip tone="bg-brand-soft text-brand">Listed on SponsorWise</Chip>}
      </div>
      {chapter === 7 ? <Stars count={5} label="Priya rated Fizzora" /> : null}
    </Card>
  );
}

function GhostCard({ title, text }) {
  return (
    <Card className="!bg-white/10 !text-white !shadow-none">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className="h-2.5 w-2.5 rounded-full bg-marigold" />{title}
      </div>
      <div className="mt-1 text-xs text-white/70">{text}</div>
    </Card>
  );
}

function SideCard({ chapter }) {
  switch (chapter) {
    case 0:
      return <GhostCard title="Brands need crowds" text="Drinks, phones, banks, colleges: all looking for the right audience." />;
    case 1:
      return (
        <Card>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-good">
            <span className="relative flex h-2.5 w-2.5">
              <span className="story-anim absolute inset-0 animate-ping rounded-full bg-good/60" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-good" />
            </span>
            Listing is live
          </div>
          <div className="mt-1.5 text-sm font-semibold">Visible to brands across MP</div>
          <div className="mt-1 text-xs text-ink-soft">Brands can filter by city, category and date to find it.</div>
        </Card>
      );
    case 2:
      return (
        <Card>
          <Who initial="F" name="Fizzora Beverages" role="Sponsor · Bhopal" tone="bg-brand-soft text-brand" />
          <div className="mt-2.5 text-[11px] font-semibold text-ink-faint">Looking for</div>
          <div className="mt-1 flex flex-wrap gap-1">
            <Chip tone="bg-brand text-white">Indore</Chip>
            <Chip tone="bg-brand text-white">Food festival</Chip>
          </div>
          <div className="mt-2 text-xs font-semibold text-good">1 event matches ✓</div>
        </Card>
      );
    case 3:
      return (
        <Card>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">AI analysis</div>
          <div className="mt-2 flex items-center gap-3">
            <MatchRing />
            <div className="space-y-1 text-xs">
              <div><span className="text-ink-faint">Turnout</span> <b>6,400</b></div>
              <div><span className="text-ink-faint">Brand fit</span> <b>85%</b></div>
              <div><span className="text-ink-faint">Per person</span> <b>₹7</b></div>
            </div>
          </div>
        </Card>
      );
    case 4:
      return (
        <Card>
          <div className="space-y-1.5 text-xs">
            {NEGOTIATION.map(({ at, fromSponsor, message }, i) => (
              <Bubble key={message} side={fromSponsor ? "right" : "left"} delay={at} strong={i === NEGOTIATION.length - 1}>{message}</Bubble>
            ))}
          </div>
        </Card>
      );
    case 5:
      return (
        <Card className="!bg-good !text-white">
          <div className="font-display text-xl font-bold">Deal agreed!</div>
          <div className="font-display text-2xl font-bold text-marigold">₹45,000</div>
          <div className="mt-0.5 text-xs text-white/85">Fizzora sponsors Indore Food Festival.</div>
        </Card>
      );
    case 6:
      return (
        <Card>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">18 January · Indore</div>
          <div className="mt-1 text-sm font-semibold">The festival is on 🎉</div>
          <div className="mt-1 text-xs text-ink-soft">Crowds at every stall, and Fizzora's is right by the main stage.</div>
        </Card>
      );
    default:
      return (
        <Card>
          <Who initial="F" name="Fizzora Beverages" role="Sponsor · Bhopal" tone="bg-brand-soft text-brand" />
          <Stars count={4} label="Fizzora rated the event" />
          <div className="mt-2 text-xs font-semibold text-brand">Both confirmed · reputations grow</div>
        </Card>
      );
  }
}

function Bubble({ side, delay, strong, children }) {
  return (
    <div className={cn("flex", side === "right" ? "justify-end" : "justify-start")}>
      <span
        className={cn(
          "story-anim max-w-[85%] rounded-2xl px-2.5 py-1.5",
          side === "right" ? "story-in-right rounded-br-md" : "story-in-left rounded-bl-md",
          strong ? "bg-good text-white" : side === "right" ? "bg-brand-soft text-brand" : "bg-sand text-ink"
        )}
        style={{ animationDelay: `${delay}ms` }}
      >
        <span className="block text-[10px] font-semibold opacity-70">{side === "right" ? "Fizzora" : "Priya"}</span>
        {children}
      </span>
    </div>
  );
}

function MatchRing() {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setValue(72), 120);
    return () => clearTimeout(timer);
  }, []);
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative h-14 w-14 shrink-0">
      <svg viewBox="0 0 56 56" className="-rotate-90" aria-hidden="true">
        <circle cx="28" cy="28" r={radius} fill="none" stroke="#F3EEE5" strokeWidth="6" />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="#1C7C54"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value / 100)}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display text-sm font-bold text-good">{value}%</span>
    </div>
  );
}

// ─────────────────────────────
// The whole story
// ─────────────────────────────

export default function MpStory() {
  const [chapter, setChapter] = useState(0);
  const [reducedMotion] = useState(prefersReducedMotion);
  const [playing, setPlaying] = useState(!reducedMotion);
  const [visible, setVisible] = useState(true);
  const root = useRef(null);

  // Rest while scrolled out of view
  useEffect(() => {
    if (!root.current || !("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  const running = playing && visible;
  const current = CHAPTERS[chapter];
  const last = chapter === CHAPTERS.length - 1;

  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => setChapter((c) => (c + 1) % CHAPTERS.length), current.ms);
    return () => clearTimeout(timer);
  }, [running, chapter, current.ms]);

  const go = (next) => setChapter((next + CHAPTERS.length) % CHAPTERS.length);

  return (
    <section ref={root} aria-label="The SponsorWise story" className="overflow-hidden rounded-3xl bg-brand-strong text-left text-white shadow-lift">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]">
        {/* Narration */}
        <div className="order-2 flex flex-col p-5 sm:p-8 lg:order-1 lg:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-marigold">
            Chapter {chapter + 1} of {CHAPTERS.length}
          </p>
          {/* Tall enough for the longest chapter, so the page doesn't shift as the text changes */}
          <div key={chapter} className="mt-3 min-h-[11.5rem] animate-rise sm:min-h-[9rem] lg:min-h-[12.5rem]">
            <h2 className="font-display text-2xl font-bold leading-tight text-white sm:text-3xl">{current.title}</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-white/75 sm:text-base">{current.text}</p>
            {last ? (
              <a href="#choose" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-marigold hover:underline">
                Choose your side <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}
          </div>

          <div className="mt-6 flex items-center gap-1">
            <button type="button" onClick={() => go(chapter - 1)} aria-label="Previous chapter" className="flex h-10 w-10 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause the story" : "Play the story"}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
            >
              {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => go(chapter + 1)} aria-label="Next chapter" className="flex h-10 w-10 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <ol className="mt-4 flex gap-1.5 lg:mt-6 lg:flex-col lg:gap-0.5">
            {CHAPTERS.map((item, i) => (
              <li key={item.title} className="flex-1">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Chapter ${i + 1}: ${item.title}`}
                  aria-current={i === chapter ? "step" : undefined}
                  className={cn(
                    "group flex w-full items-center gap-3 rounded-lg py-2 text-left transition lg:px-2 lg:hover:bg-white/5",
                    i === chapter ? "text-white" : "text-white/45"
                  )}
                >
                  <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/15 lg:h-6 lg:w-1 lg:shrink-0">
                    {i < chapter ? <span className="absolute inset-0 bg-marigold/70" /> : null}
                    {i === chapter ? (
                      <span
                        key={`${chapter}-${running}`}
                        className={cn("absolute inset-0 origin-left bg-marigold lg:origin-top", running && "story-anim story-fill")}
                        style={running ? { animationDuration: `${current.ms}ms` } : undefined}
                      />
                    ) : null}
                  </span>
                  <span className="hidden truncate text-sm font-medium lg:block">{item.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* Map stage */}
        <div className="order-1 flex items-center bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.07),transparent_70%)] p-3 sm:p-6 lg:order-2">
          {/* The cards sit under the map, so the whole state stays in view */}
          <div className="w-full">
            <MpMap chapter={chapter} reducedMotion={reducedMotion} />

            {/* Two fixed-height slots, so nothing on the page shifts as chapters change */}
            <div className="mt-3 grid auto-rows-[10.75rem] gap-2 sm:grid-cols-2 sm:gap-3">
              <div key={chapter === 0 ? "intro" : "priya"} className="animate-rise [&>*]:h-full">
                {chapter === 0 ? (
                  <GhostCard title="Organizers need sponsors" text="Fests, festivals and concerts in every city, looking for brands to back them." />
                ) : (
                  <OrganizerCard chapter={chapter} />
                )}
              </div>
              <div key={chapter} className="animate-rise [&>*]:h-full">
                <SideCard chapter={chapter} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
