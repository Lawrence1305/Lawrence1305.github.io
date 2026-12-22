// Reviewed against the question images and mark schemes, indexed by sitting and
// original question number. A numeral is an FP2 chapter, not a difficulty score.
// In particular, series solutions of differential equations belong to §6.4.
const fp2 = {
  '2014-06': '213364357',
  '2015-06': '12436573',
  '2016-06': '214635733',
  '2017-06': '31256473',
  '2018-06': '14632537',
  '2019-06': '13243657',
  '2020-10': '62133475',
  '2021-01': '32146573',
  '2021-06': '23761534',
  '2021-10': '313463572',
  '2022-01': '35176234',
  '2022-06': '21346753',
  '2023-01': '624613375',
  '2023-06': '23153647',
  '2024-01': '13267534',
  '2024-06': '3624136537',
  '2025-01': '41627533',
  '2025-06': '363524713',
  '2025-06A': '14632753',
  '2026-01': '264613357',
  '2026-01A': '31426537',
  '2026-06': '36142753',
  '2026-06A': '12653347',
}

// Require a task-specific signal before promoting a later chapter. A bare
// "dx", "root", "at rest", "mean" or "general solution" isn't sufficient.
const derivative =
  /differentiat|derivative|stationary point|tangent to (?:the )?(?:curve|c\b)|normal to (?:the )?(?:curve|c\b)|gradient of (?:the )?curve|\bd\s*[²2]?\s*y\b|\bf\s*[′'’]/
const integral =
  /∫|\bintegrat|constant of integration|antiderivative|\barea (?:of|enclosed by) (?:the )?(?:shaded|finite|region)|area under|bounded by (?:the )?curve/
const trig =
  /\b(?:sin|cos|tan|cosec|cot|sec)(?![a-z]{2})|trigonometric|radian|sector|arc length|sine rule|cosine rule/
const evidence = {
  P1: [
    null,
    /straight line|parallel to|perpendicular to|midpoint|gradient of (?:the )?line|line (?:l|passes|through|with equation)/,
    trig,
    derivative,
    integral,
  ],
  P2: [
    /counter.?example|exhaustion|disprove/,
    /remainder|factor theorem|polynomial|divisible by (?:x|\()/,
    /circle|diameter/,
    /\bsequence|progression|binomial|expansion|common (?:ratio|difference)|sum to infinity/,
    /\blog|exponential/,
    trig,
    /differentiat|stationary|turning point|maximum|minimum|rate of change|using calculus.{0,60}(?:maximum|minimum)/,
    /trapez|integrat|∫|area (?:of|enclosed by) (?:the )?(?:shaded|finite|region)|bounded by (?:the )?curve/,
  ],
  P3: [
    null,
    trig,
    /\blog|exponential|\bln\b/,
    derivative,
    integral,
    /iterat|change of sign|root.{0,40}(?:between|interval)|staircase diagram|cobweb/,
  ],
  P4: [
    /contradiction/,
    /partial fractions?/,
    /parametric|parameter t|cartesian equation/,
    /binomial|ascending powers|expansion/,
    derivative,
    /∫|\bintegrat|differential equation|volume of|revolv|separation of variables|area of (?:the )?(?:region|shaded)/,
    /\bvector|scalar product|fixed origin|position vectors?|unit vectors?/,
  ],
  FP1: [
    /complex|argand|conjugate|imaginary/,
    /sum of (?:the )?roots|product of (?:the )?roots|roots of (?:the )?quadratic/,
    /newton|bisection|interpolation|interval halving/,
    /parabola|hyperbola|directrix|focus/,
    /matrix|matrices|determinant|singular/,
    /transformation|rotation|reflection|enlargement/,
    /summation|sum of (?:the )?series|∑.{0,14}\br\b/,
    /induction|inductive/,
  ],
  FP2: [
    /inequality/,
    /method of differences|telescop/,
    /argand|moivre|complex number|z.plane/,
    /first.order|integrating factor|differential equation|\bdy\s*\/\s*dx/,
    /second.order|auxiliary equation|complementary function|particular integral|d\s*2\s*y\s*\/?\s*d\s*x\s*2/,
    /maclaurin|taylor|series solution|ascending powers|third derivative/,
    /polar equation|polar coordinates|initial line/,
  ],
  FP3: [
    /hyperbolic|sinh|tanh|cosh/,
    /ellipse|hyperbola|directrix|eccentricity|foci/,
    derivative,
    /∫|\bintegrat|surface area|area of (?:the )?surface|arc length|length of (?:the )?curve|volume of|reduction formula/,
    /\bvector|scalar product|fixed origin|tetrahedron|\bplane\b/,
    /eigen|matrix|matrices|determinant/,
  ],
  M1: [
    null,
    /bearing|unit vectors|position vector|north|east/,
    /speed.time|velocity.time|constant acceleration|moves freely|projected vertically/,
    /impulse|momentum|collision|pulley|tension|friction|resistance offered|resultant force|newton.s law|tows|trailer/,
    /equilibrium|on the point of (?:slipping|moving)|limiting friction/,
    /\bmoments? (?:about|of a force)|\b(?:beam|plank|ladder|pivot|uniform rod|horizontal rod)\b/,
  ],
  M2: [
    null,
    /centre of mass|lamina/,
    /work done|kinetic energy|potential energy|power|rate of working|conservation of energy/,
    /restitution|impulse|colli|momentum/,
    /ladder|hinge|(?:rod|beam).{0,220}equilibrium|equilibrium.{0,220}(?:rod|beam)/,
  ],
  M3: [
    null,
    /elastic|spring|modulus of elasticity/,
    /simple harmonic|oscillat|amplitude/,
    /circular|horizontal circle|vertical circle|angular speed|angular velocity|centripetal/,
    /centre of mass|lamina|centre of gravity/,
  ],
  S1: [
    null,
    /histogram|quartile|outlier|box plot|stem.and.leaf|skew/,
    /venn|independent events|mutually exclusive|conditional probability/,
    /regression|correlation|scatter diagram|least squares|product moment/,
    /discrete random|probability distribution|probability function|discrete uniform/,
    /\bnormal(?:ly)? (?:distribution|distributed)|\bnormal model|standard normal/,
  ],
  S2: [
    /binomial|poisson/,
    /density function|cumulative distribution|continuous random variable/,
    /uniform|rectangular distribution|normal approximation|suitable approximation|continuity correction/,
    /hypothes|significance|critical region|sampling distribution|sampling frame|census|test statistic|one.tailed|two.tailed|test (?:whether|the claim)|meaning of (?:a )?statistic/,
  ],
  S3: [
    /independent|normally distributed/,
    /stratified|quota|systematic sampl|sampling frame/,
    /confidence|unbiased|standard error|central limit|hypothesis test|significance level/,
    /goodness of fit|contingency|expected frequenc|chi.squared|degrees of freedom|association between|test.{0,35}suitable model|fits? (?:a |the )?(?:poisson|binomial|normal)/,
    /spearman|rank correlation|product moment|correlation coefficient|regression line/,
  ],
  D1: [
    /bubble sort|quick sort|bin packing|first fit|binary search/,
    /dijkstra|kruskal|prim.s|spanning tree/,
    /route inspection|chinese postman|travell?ing salesman|nearest neighbour|travelling|\btour\b|shortest closed|traverses? (?:each|every)/,
    /activity network|critical path|precedence|gantt|float|cascade chart|critical activities|schedul|activities|minimum number of workers/,
    /linear programming|feasible region|objective function/,
  ],
}

export function primaryTopic(q) {
  const [first] = q.tags
  if (q.lines) return first
  if (q.u === 'FP2') {
    const reviewed = fp2[q.date + (q.v || '')]?.[q.n - 1]
    if (reviewed) return `FP2.${reviewed}`
  }
  const text = q.text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
  const units = { C12: ['P1', 'P2'], C34: ['P3', 'P4'] }[q.u] || [q.u]
  const candidates = new Set(q.tags)
  // A fraction dy/dx is not an integration task. A tangent to a circle is
  // coordinate geometry, not necessarily an application of differentiation.
  if (derivative.test(text) && !integral.test(text)) {
    candidates.delete('P1.5')
    candidates.delete('P3.5')
  }
  if (q.u === 'FP1' && !/induction|inductive/.test(text))
    candidates.delete('FP1.8')
  if (q.u === 'S1' && !/normal/.test(text)) candidates.delete('S1.6')
  if (q.u === 'M1' && !evidence.M1[4].test(text)) candidates.delete('M1.5')
  if (
    q.u === 'S2' &&
    !evidence.S2[3].test(text) &&
    !/statistic|population|sampl(?:e|ing) (?:unit|method)/.test(text)
  )
    candidates.delete('S2.4')
  if (q.u === 'P1') {
    if (
      /∫|\bintegrat|constant of integration/.test(text) ||
      (/f\s*[′'’]|\bd\s*y\b|∑/.test(text) &&
        /(?:find|determine|obtain)\s+f\s*\(\s*\)?\s*x\s*\)?(?:[,. ]|$)/.test(
          text,
        ))
    )
      return 'P1.5'
    if (!derivative.test(text) && candidates.has('P1.5')) return 'P1.5'
  }
  if (q.u === 'P2' && /counter.?example|proof by exhaustion/.test(text))
    return 'P2.1'
  if (q.u === 'FP1' && /newton.raphson|bisection|interpolation/.test(text))
    return 'FP1.3'
  if (q.u === 'FP1' && /induction/.test(text)) return 'FP1.8'
  if (q.u === 'FP1' && !candidates.size)
    return /matrix|matrices/.test(text) ? 'FP1.5' : 'FP1.7'
  if (
    q.u === 'D1' &&
    /bin packing|first.fit|bubble.?sort|quick.?sort|binary search/.test(text) &&
    !/travell|linear programming|critical path/.test(text)
  )
    return 'D1.1'
  if (
    q.u === 'M1' &&
    /bearing|ship|boats?\b/.test(text) &&
    !/impulse|force|momentum/.test(text)
  )
    return 'M1.2'
  if (
    q.u === 'P4' &&
    /partial fraction/.test(text) &&
    /differential equation|general solution|particular solution|∫|integrat/.test(
      text,
    )
  )
    return 'P4.6'
  const supported = []
  for (const unit of units) {
    evidence[unit]?.forEach((rule, i) => {
      const code = `${unit}.${i + 1}`
      if (!rule?.test(text)) return
      if (units.length > 1 && !candidates.has(code)) return
      if (unit === 'P1' && i === 4 && !/∫|\bintegrat/.test(text)) return
      if (
        unit === 'P1' &&
        i === 1 &&
        !candidates.has(code) &&
        /sketch|asymptote/.test(text)
      )
        return
      if (
        unit === 'P2' &&
        i === 5 &&
        candidates.has('P2.3') &&
        !/sin|cos|tan\s*[θ(]/.test(text)
      )
        return
      if (unit === 'P3' && i === 2 && !candidates.has(code)) return
      if (unit === 'P4' && i === 4 && /differential equation/.test(text)) return
      if (
        unit === 'M1' &&
        i === 3 &&
        /equilibrium/.test(text) &&
        !/colli|impulse|accelerat|pulley/.test(text)
      )
        return
      supported.push(code)
    })
  }
  // For weak OCR keep a single original candidate rather than inventing a later skill.
  const ordered = [...candidates].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  )
  return supported.at(-1) || ordered.at(-1) || first
}
