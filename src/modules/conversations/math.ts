import { h, type VNode } from 'vue'

const symbols = new Map(
  Object.entries({
    times: '×',
    div: '÷',
    cdot: '·',
    pm: '±',
    mp: '∓',
    neq: '≠',
    ne: '≠',
    leq: '≤',
    geq: '≥',
    le: '≤',
    ge: '≥',
    approx: '≈',
    equiv: '≡',
    propto: '∝',
    infty: '∞',
    rightarrow: '→',
    leftarrow: '←',
    Rightarrow: '⇒',
    to: '→',
    sum: '∑',
    prod: '∏',
    int: '∫',
    partial: '∂',
    ldots: '…',
    cdots: '⋯',
    circ: '∘',
    in: '∈',
    notin: '∉',
    cup: '∪',
    cap: '∩',
    subset: '⊂',
    forall: '∀',
    exists: '∃',
    nabla: '∇',
    angle: '∠',
    perp: '⊥',
    alpha: 'α',
    beta: 'β',
    gamma: 'γ',
    delta: 'δ',
    epsilon: 'ε',
    theta: 'θ',
    eta: 'η',
    lambda: 'λ',
    mu: 'μ',
    sigma: 'σ',
    pi: 'π',
    rho: 'ρ',
    phi: 'φ',
    psi: 'ψ',
    omega: 'ω',
    tau: 'τ',
    nu: 'ν',
    xi: 'ξ',
    chi: 'χ',
    Gamma: 'Γ',
    Delta: 'Δ',
    Theta: 'Θ',
    Lambda: 'Λ',
    Sigma: 'Σ',
    Pi: 'Π',
    Phi: 'Φ',
    Psi: 'Ψ',
    Omega: 'Ω',
  })
)

// 模型有时在中文算式中直接输出乘除命令。只处理正文里的运算符，路径和代码原样保留。
export function readableOperators(text: string) {
  return text.replace(
    /(?<![\\a-zA-Z:])\\(times|div|cdot|pm|leq|geq|neq|approx)(?![a-zA-Z])/gu,
    (raw, key: string) => symbols.get(key) ?? raw
  )
}

const functions = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'log',
  'ln',
  'lim',
  'max',
  'min',
  'exp',
  'det',
  'mod',
])
const spacing = new Map(
  Object.entries({
    ',': '0.17em',
    ':': '0.23em',
    ';': '0.28em',
    ' ': '0.33em',
    quad: '1em',
    qquad: '2em',
  })
)

/** 只构造 Chrome 原生 MathML 节点。未知命令和未闭合表达式保留原文，以便复制和流式补全。 */
export function mathContent(raw: string): VNode | string {
  const block = raw.startsWith('$$') || raw.startsWith('\\[')
  const width = !block && raw.startsWith('$') ? 1 : 2
  const expression = raw.slice(width, -width).trim()
  if (!expression || expression.length > 2000) return raw
  const tokens =
    expression.match(/\\(?:[A-Za-z]+|.)|(?:\d+(?:\.\d+)?)|[\p{Script=Han}]+|\s+|[^\s]/gu) ?? []
  if (tokens.length > 480) return raw
  let at = 0
  const fail = (): never => {
    throw new Error('incomplete')
  }
  function next() {
    while (at < tokens.length && /^\s/.test(tokens[at]!)) at++
    return tokens[at]
  }
  function atom(depth: number): VNode {
    if (depth > 16) return fail()
    const token = next()
    if (!token || ['}', '_', '^'].includes(token)) return fail()
    at++
    if (token === '{') {
      const group = row(depth + 1)
      if (tokens[at++] !== '}') return fail()
      return group
    }
    if (/^\d/.test(token)) return h('mn', token)
    if (!token.startsWith('\\')) {
      if (/^\p{Script=Han}/u.test(token)) return h('mtext', token)
      return h(/^\p{Letter}$/u.test(token) ? 'mi' : 'mo', token)
    }
    const command = token.slice(1)
    if (command === 'left' || command === 'right') return atom(depth + 1)
    if (command === 'sqrt') return h('msqrt', [atom(depth + 1)])
    if (['frac', 'dfrac', 'tfrac'].includes(command))
      return h('mfrac', [atom(depth + 1), atom(depth + 1)])
    if (['text', 'mathrm', 'operatorname'].includes(command)) {
      if (next() !== '{') return fail()
      const start = ++at
      while (at < tokens.length && tokens[at] !== '}') at++
      if (at >= tokens.length) return fail()
      const text = tokens.slice(start, at++).join('')
      return h('mtext', text)
    }
    if (command === '!') return h('mspace', { width: '0' })
    if (spacing.has(command)) return h('mspace', { width: spacing.get(command) })
    if (functions.has(command)) return h('mi', { mathvariant: 'normal' }, command)
    if (/^[%$#&_{}|[\]]$/.test(command)) return h('mo', command)
    const value = symbols.get(command)
    if (!value) return fail()
    return h(/^\p{Letter}$/u.test(value) ? 'mi' : 'mo', value)
  }
  function row(depth: number): VNode {
    const nodes: VNode[] = []
    while (next() && next() !== '}') {
      const base = atom(depth)
      let sub: VNode | undefined
      let sup: VNode | undefined
      while (next() === '_' || next() === '^') {
        const kind = tokens[at++]
        if (kind === '_' && !sub) sub = atom(depth + 1)
        else if (kind === '^' && !sup) sup = atom(depth + 1)
        else return fail()
      }
      nodes.push(
        sub && sup
          ? h('msubsup', [base, sub, sup])
          : sub
            ? h('msub', [base, sub])
            : sup
              ? h('msup', [base, sup])
              : base
      )
    }
    return h('mrow', nodes)
  }
  try {
    const content = row(0)
    if (at !== tokens.length) return raw
    return h('math', { display: block ? 'block' : 'inline' }, [content])
  } catch {
    return raw
  }
}
