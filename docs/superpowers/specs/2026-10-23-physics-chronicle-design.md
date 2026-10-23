# Physics Chronicle Design

Date: 2026-10-23
Status: Draft pending user review

## 1. Purpose

Add a self-contained physics history project to Lawrence's portfolio. The project presents
the emergence and development of physics as a scientific discipline in a horizontally
scrollable, historically styled chronology. Each milestone opens a detailed archive record
covering the context, people, event, evidence, concepts, derivations, and later impact.

The experience should feel like moving through a carefully kept scientific archive rather
than browsing a generic card grid. Historical character must not reduce readability or
interaction smoothness.

## 2. Scope

### In scope

- A public route at `/physics-chronicle/`.
- A dynamic detail route at `/physics-chronicle/[slug]/`.
- A continuous horizontal chronology from Galileo to contemporary physics.
- Mouse, trackpad, touch, keyboard, and explicit previous/next navigation.
- Era navigation and current-year feedback.
- At least 18 substantive milestones with accurate dates, people, concepts, and sources.
- Responsive layouts for desktop, tablet, and mobile.
- A project entry linking to the experience from the existing project listing.
- Reduced-motion behavior and accessible detail-page content.

### Out of scope

- User accounts, comments, quizzes, or progress tracking.
- A CMS or remote data source.
- AI-generated historical imagery presented as documentary evidence.
- Full mathematical derivations for every milestone. Derivations are included when they
  materially explain the discovery; otherwise the record gives a concise conceptual proof.

## 3. Narrative Range

The chronology begins around 1600 with Galileo's work on motion and observation because
that is the practical starting point of physics as an experimental, mathematical
discipline. It does not attempt to catalogue ancient natural philosophy.

The timeline continues through:

- the mechanical and optical revolution;
- thermodynamics and electromagnetism;
- relativity and quantum mechanics;
- nuclear and particle physics;
- cosmology, gravitational waves, and quantum information.

Years use accepted historical dates. Events that span several years use the year most
commonly associated with publication, first observation, or decisive confirmation.

## 4. Visual System

The selected visual direction is "Science Archive."

### Color

- Ink: `#211d18`
- Parchment: `#e9dfcb`
- Paper: `#f6f0e4`
- Oxidation red: `#9c3d2e`
- Supporting olive-gray: `#5f6654`

Colors are defined as CSS custom properties. Tints and shadows are derived from these
values with `color-mix()` or alpha, not from unrelated hues.

### Typography

- Display and major dates: Cormorant Garamond, with a serif fallback for Latin text.
- Chinese headings and body: Noto Serif SC, Source Han Serif SC, Songti SC, SimSun, serif.
- Labels, coordinates, and archival metadata: Courier New or another monospace face.

Chinese body copy is at least 16px. Detail-page line length is capped near 68 characters.

### Layout

- 8px base spacing unit.
- Sharp archival geometry: 2px to 6px radii, never large pill cards.
- Offset paper shadows and fine rules replace generic elevated cards.
- The chronology is edge-to-edge and fills the available viewport below its header.
- Detail pages use the approved split structure: a sticky left archive plate for year,
  title, people, and formula, and a continuous right reading column.

### Motion

- Primary easing: `cubic-bezier(0.22, 1, 0.36, 1)`.
- User-driven scrolling uses native compositor scrolling; custom wheel smoothing runs in
  `requestAnimationFrame`.
- Card hover raises paper by 2px to 3px and deepens the offset shadow.
- Detail navigation uses Astro view transitions for date and title continuity.
- `prefers-reduced-motion` disables smoothing, parallax, and non-essential transitions.

## 5. Information Architecture

### Route structure

- `/physics-chronicle/` — horizontal chronology.
- `/physics-chronicle/[slug]/` — individual discovery record.
- `/projects/` — contains a project entry linking to the chronicle.

The chronicle uses its own full-width layout rather than the portfolio's 900px content
shell. It retains a compact link back to Lawrence's site and a project identity.

### Timeline structure

The timeline is one continuous horizontal strip divided into eras:

1. Measurement and motion, 1600-1700.
2. Fields and heat, 1700-1900.
3. Relativity and quanta, 1900-1950.
4. Particles, cosmos, and information, 1950-present.

Each era has a large, low-contrast background word and a corresponding marker in the
compact era navigator. Milestones are cards attached to a central rule. Alternating cards
above and below the rule create a readable, museum-like rhythm.

Time is continuous but not strictly proportional. Milestones receive enough negative
space for their content, while nearby dates stay visibly close. This avoids crowding
early events and extreme empty space between sparse periods.

### Card content

Each timeline card includes:

- year;
- discovery title;
- one-sentence significance statement;
- one to three people;
- a short concept label;
- a visible "open archive" affordance.

Cards are not generic rounded panels. They behave like catalog slips pinned to the
timeline, with paper texture, offset shadow, and a small oxidation-red filing mark.

## 6. Detail Page

The detail page is organized as a scientific archive record:

1. Archive header: year, title, era, key formula, and people.
2. Story background: the unresolved question or intellectual context.
3. Key event: what happened and why it was a break from prior thinking.
4. Evidence and experiment: the observation, apparatus, or reasoning that supported it.
5. Concept and derivation: definitions, core equations, and a short derivation where
   appropriate.
6. Aftermath: confirmation, competing ideas, later discoveries, and limits.
7. Sources: at least two reputable references for substantive factual claims.

The left column remains sticky on desktop. On mobile it becomes a compact opening plate
above the reading column. The bottom of the page provides previous and next milestones
ordered chronologically.

## 7. Data Model

All content lives in `src/data/physics-chronicle.ts`; no content is duplicated in page
templates.

```ts
type PhysicsEra = {
  id: string;
  label: string;
  shortLabel: string;
  range: string;
  intro: string;
};

type PhysicsPerson = {
  name: string;
  displayName?: string;
  lifespan?: string;
  role: string;
};

type PhysicsSource = {
  label: string;
  url: string;
  publisher: string;
};

type PhysicsMilestone = {
  slug: string;
  year: number;
  displayYear: string;
  eraId: string;
  title: string;
  subtitle: string;
  summary: string;
  people: PhysicsPerson[];
  background: string[];
  keyEvent: string[];
  evidence: string[];
  concepts: Array<{ name: string; explanation: string }>;
  keyFormula?: string;
  derivation?: {
    premise: string;
    steps: string[];
    result: string;
  };
  aftermath: string[];
  sources: PhysicsSource[];
  tags: string[];
};
```

The exported milestone array is sorted chronologically. Slugs are stable, lowercase, and
human-readable. Helper functions expose lookup by slug and previous/next records.

## 8. Component Boundaries

- `PhysicsChronicleLayout.astro` — document shell, fonts, metadata, and archive-specific
  tokens.
- `ChronicleHeader.astro` — title, short introduction, era navigation, and return link.
- `PhysicsTimeline.astro` — timeline markup generated from data.
- `PhysicsCard.astro` — one accessible archive card.
- `TimelineControls.astro` — previous/next and current-position controls.
- `physics-timeline.ts` — horizontal wheel handling, keyboard navigation, position
  observation, and cleanup. It must not own content or layout.
- `physics-chronicle/index.astro` — composes the chronology.
- `physics-chronicle/[slug].astro` — resolves the record and composes the detail page.
- `PhysicsRecord.astro` — renders the structured detail sections.

These units keep data, presentation, and interaction independent and testable.

## 9. Interaction Design

### Desktop and trackpad

- Native horizontal trackpad gestures scroll the timeline.
- Vertical mouse-wheel input over the timeline is converted into horizontal movement with
  a small damped animation.
- Shift+wheel remains a native horizontal gesture.
- Explicit left and right controls are always visible.
- Keyboard `ArrowLeft` and `ArrowRight` move one card when the timeline or its controls
  have focus.
- `Home` and `End` jump to the first and last record.

Smoothing must stop on user pointer, touch, or keyboard input to avoid fighting direct
manipulation. No animation runs continuously when the page is idle.

### Touch

- Native one-finger horizontal swiping is preserved.
- Vertical page gestures begin normally and are not hijacked.
- Cards use proximity snapping so a swipe can settle on a readable record without feeling
  magnetic.

### Position feedback

- A thin progress rule and year indicator reflect the record nearest the viewport center.
- Era labels become active as their range enters the center band.
- The browser URL does not change while scrolling; only card activation opens a detail page.

## 10. Accessibility and Resilience

- Every card is a real link with descriptive accessible text.
- Focus styles use a 2px oxidation-red outline with sufficient offset.
- Interactive cards have at least a 44px target on touch devices.
- Decorative textures and era watermarks are hidden from assistive technology.
- All scientific formulas include readable text equivalents.
- The timeline is reachable with Tab, and all content remains available without
  JavaScript.
- JavaScript failure degrades to native horizontal overflow with visible controls.
- External sources open in a new tab and identify their destination.
- Reduced-motion users receive immediate navigation and no wheel damping.

## 11. Responsive Behavior

- Desktop: full-height horizontal stage, alternating cards, sticky header controls.
- Tablet: shorter card rhythm, era navigator scrolls horizontally, two-column detail
  layout remains.
- Mobile: one-column detail page; timeline remains horizontal; card width targets 78vw
  with adjacent-card peeks; header reduces to title plus controls.
- There must be no horizontal page overflow outside the timeline scroller.

## 12. Error Handling

- Unknown detail slugs use Astro's static 404 route.
- Missing optional formulas or derivations omit the corresponding section.
- Broken or empty milestone data fails the build through TypeScript checks and content
  assertions.
- The timeline shows a clear empty state if no records are available.
- External source links are validated manually; the site does not fetch them at runtime.

## 13. Initial Content Set

The initial release contains at least these milestones:

1. Galileo's experimental study of motion, c. 1600.
2. Newton's laws and universal gravitation, 1687.
3. Cavendish measures gravity's weakness, 1798.
4. Volta's electric pile, 1800.
5. Ørsted links electricity and magnetism, 1820.
6. Faraday's electromagnetic induction, 1831.
7. Joule and the mechanical equivalent of heat, 1843-1850.
8. Maxwell's electromagnetic field equations, 1865.
9. Michelson and Morley's ether experiment, 1887.
10. Thomson discovers the electron, 1897.
11. Planck introduces energy quanta, 1900.
12. Einstein's special relativity and light quanta, 1905.
13. Rutherford reveals the atomic nucleus, 1911.
14. Einstein completes general relativity, 1915.
15. Quantum mechanics is consolidated, 1925-1927.
16. Dirac predicts antimatter, 1928.
17. Fission demonstrates mass-energy conversion, 1938-1939.
18. Higgs boson observed, 2012.
19. LIGO detects gravitational waves, 2015.

The implementation may add more milestones, but must not remove coverage without
replacing it with a comparably important discovery.

## 14. Verification

- `npm run build` completes without schema, TypeScript, or routing errors.
- Browser console has no errors on desktop or mobile widths.
- Desktop wheel, trackpad, drag, keyboard, and next/previous controls work.
- Touch swiping works without blocking vertical page movement.
- Timeline progress and era indicator match the centered record.
- Every timeline link resolves to the correct detail page.
- Previous/next links follow chronological order at both ends.
- Layout is checked at 1440px, 1024px, 768px, and 390px widths.
- Keyboard focus order is logical and visible.
- Reduced-motion mode removes damping and transitions.
- Detail source links and factual dates are spot-checked against the cited sources.
- Existing portfolio pages still build and render.

## 15. Success Criteria

- The user can understand the arc of physics in one horizontal pass.
- It is obvious that cards open deeper records.
- Horizontal movement feels continuous and controlled on mouse, trackpad, touch, and
  keyboard.
- The visual language reads as a scientific archive without compromising modern
  readability.
- At least one representative record makes the background, people, event, evidence,
  concept, derivation, and aftermath easy to follow.
