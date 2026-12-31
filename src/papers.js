// The parser never requests a remote URL. Only searchRelated contacts Europe PMC.
// Results are plain text, including untrusted text from local files and the API.
const clean = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/\u00ad/g, '')
    .replace(/[‐‑‒–−]/g, '-')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
const flat = (s) =>
  clean(s)
    .replace(/([a-z]{2,})-\s*\n\s*([a-z]{2,})/g, '$1$2')
    .replace(/-\s*\n\s*/g, '-')
    .replace(/\s+([,.;)])/g, '$1')
    .replace(/\s+/g, ' ')
const clip = (s, limit) => (s.length <= limit ? s : s.slice(0, limit).replace(/\s+\S*$/, '') + '…')
const doiIn = (s) =>
  (s.match(/\b10\.\d{4,9}\/[-._;()/:a-z0-9]+/i)?.[0] || '').replace(/[.,;:]+$/, '')

// Retain PDF reading order. Font and baseline changes separate front matter,
// heading-free abstracts and the columns that follow them.
function getLines(items) {
  const lines = []
  let line
  for (const part of items) {
    if (typeof part.str !== 'string') continue
    const { str, height, transform, width } = part
    const [, , , , x, y] = transform
    if (str) {
      if (!line || Math.abs(line.y - y) > Math.max(2, line.size * 0.6) || x - line.end > 40) {
        line = { text: '', size: height, y, end: x }
        lines.push(line)
      }
      if (x - line.end > height * 0.2) line.text += ' '
      line.text += str
      line.end = x + width
    }
    if (part.hasEOL) line = null
  }
  return lines.filter((l) => l.text.trim())
}

function firstPage(lines, info) {
  const first = lines.slice(0, 45)
  const max = Math.max(
    ...first.filter((l) => l.text.length > 8 && !/https?:/.test(l.text)).map((l) => l.size),
  )
  const large = first.filter((l) => l.size >= max * 0.94).slice(0, 5)
  const meta = flat(info?.Title)
  const title =
    meta.length > 10 && !/^(?:untitled|microsoft word|unknown|article\b)|\.(pdf|docx?)$/i.test(meta)
      ? meta
      : flat(large.map((l) => l.text).join('\n'))
  let lead = ''
  // A first-page paragraph separated from the body in larger type.
  for (let i = 0; i < lines.length - 1; i++) {
    const size = lines[i].size
    const start = i
    while (
      lines[i + 1] &&
      Math.abs(lines[i + 1].size - size) < 0.35 &&
      lines[i].y - lines[i + 1].y < 2 * size &&
      lines[i + 1].y <= lines[i].y + 1
    )
      i++
    if (i - start < 4 || !lines[i + 1] || lines[i + 1].size >= size * 0.94) continue
    const block = flat(
      lines
        .slice(start, i + 1)
        .map((l) => l.text)
        .join('\n'),
    )
    if (
      block.length > 320 &&
      block.length < 3200 &&
      /[.!?]$/.test(block) &&
      !/@|https?:/.test(block)
    ) {
      lead = block
      break
    }
  }
  return { title, lead, doi: doiIn(flat(info?.Subject)) }
}

async function loadPDF(file, onProgress) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: 0,
  })
  try {
    const doc = await task.promise
    const pages = []
    let head = {}
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const lines = getLines((await page.getTextContent()).items)
      if (i === 1) {
        const meta = await doc.getMetadata().catch(() => null)
        head = firstPage(lines, meta?.info)
      }
      pages.push(clean(lines.map((l) => l.text).join('\n')))
      page.cleanup()
      onProgress?.(i, doc.numPages)
    }
    if (!pages.some((p) => p.length >= 20)) {
      throw new Error(
        'No readable text found. Use a searchable PDF or paste the title and abstract.',
      )
    }
    return { ...head, pages }
  } catch (e) {
    if (e.name === 'PasswordException')
      throw new Error(
        'This PDF is password protected. Import an unlocked copy or paste the abstract.',
      )
    if (e.name === 'InvalidPDFException')
      throw new Error('The PDF could not be read. Check the file or paste its text.')
    throw e
  } finally {
    await task.destroy()
  }
}

function getCaptions(pages) {
  const captions = new Map()
  const prefix =
    /^(?:#{1,6}\s*)?((?:supplementary |extended data )?(?:fig(?:ure)?\.?|table)\s*(?:S?\d+[a-z]?|[IVX]+))(?=\s*[|.:—-]\s*|\s+[A-Z][a-z]+|$)/i
  pages.forEach((page, index) => {
    const lines = page.split('\n').map((l) => l.trim())
    lines.forEach((line, i) => {
      const match = line.match(prefix)
      if (!match) return
      const label = match[1]
        .replace(/\bfig(?:ure)?\.?\s*/i, 'Figure ')
        .replace(/\btable\s*/i, 'Table ')
      let text = line.slice(match[0].length).trim()
      // Avoid treating in-line references, e.g. "Fig. 2 indicates …", as captions.
      if (text && !/^[|.:—-]|^[A-Z][a-z]/.test(text)) return
      text = text.replace(/^[|.:—-]+\s*/, '')
      for (let j = i + 1; j < lines.length && text.length < 540; j++) {
        if (
          !lines[j] ||
          prefix.test(lines[j]) ||
          /^(?:abstract|introduction|results|methods|references|discussion|article https?:)/i.test(
            lines[j],
          )
        )
          break
        if (text.length > 120 && /[.!?]$/.test(text)) break
        text += '\n' + lines[j]
      }
      text = flat(text)
      if (text && !captions.has(label))
        captions.set(label, { label, text: clip(text, 500), page: index + 1 })
    })
  })
  return Array.from(captions.values())
}

function getAbstract(text, lead) {
  const start = /(?:^|\n)\s*(?:#{1,6}\s*)?(?:abstract\b|summary(?=[ \t]*(?:[:.\-—\n]|$)))[ \t:.\-—]*/i.exec(text)
  if (!start) return lead || ''
  const body = text.slice(start.index + start[0].length).trim()
  const section = body.search(
    /(?:\n|(?<=\.) )\s*(?:#{1,6}\s*)?(?:key\s*words?|introduction|graphical abstract|highlights|references|author information|correspondence|fig(?:ure)?\.? \d+|1\.?\s+introduction)\b/i,
  )
  return clip(flat(section === -1 ? body.split(/\n\s*\n/)[0] : body.slice(0, section)), 3600)
}

// Lexical categories only. A match is evidence of a mention, not a causal edge.
const vocabulary = {
  Conditions: [
    'psoriasis|psoriatic',
    'atopic dermatitis',
    'eczema',
    'arthritis',
    'melanoma',
    'cancers?',
    'diabetes',
    'inflammation',
    'fibrosis',
    'asthma',
    'colitis',
    'lupus',
    'dermatitis',
    'carcinoma',
    'COVID-19',
  ],
  Tissues: [
    'skin',
    'epidermis',
    'dermis',
    'blood',
    'bone marrow',
    'liver',
    'lung',
    'heart',
    'kidney',
    'brain',
    'intestine',
    'gut',
    'lymph nodes?',
    'synovium',
    'tumou?rs?',
    'pancreas',
    'spleen',
  ],
  Cells: [
    'fibroblasts?',
    'keratinocytes?',
    'monocytes?',
    'macrophages?',
    'dendritic cells?',
    'myeloid cells?',
    '(?:CD[48]\\+? )?T\\d*[- ]cells?',
    'B[- ]cells?',
    'endothelial cells?',
    'epithelial cells?',
    'neutrophils?',
    'melanocytes?',
    'mast cells?',
    'lymphocytes?',
    'pericytes?',
    'Langerhans cells?',
    'natural killer cells?',
    'stem cells?',
    'neurons?',
    'microglia',
  ],
  'Cytokines and chemokines': [
    '(?:IL|interleukin)[ -]?\\d{1,2}(?:[abcefgαβγ]|[- ]?(?:alpha|beta|gamma))?',
    'TNF(?:[- ]?(?:alpha|α))?',
    'IFN(?:[- ]?(?:alpha|beta|gamma|[αβγ]))?',
    'C(?:X3?)?CL\\d+',
    'TGF[- ]?(?:beta|β)\\d?',
  ],
  'Genes and markers': [
    'WNT\\d+[a-z]?',
    'COL\\d+A\\d+',
    'KRT\\d+[A-Z]?',
    'CD\\d+[a-z]?',
    'S100A\\d+',
    'STAT\\d+',
    'JAK\\d+',
    'IL\\d+[AB]?R[A-Z]?',
    'VEGFA?',
    'MMP\\d+',
    'FOXP3',
    'ACTA2',
    'EPCAM',
    'TP53',
    'BRCA[12]',
    'EGFR',
    'HER2',
    'CXCR\\d+',
  ],
  Treatments: [
    'risankizumab',
    'guselkumab',
    'ustekinumab',
    'ixekizumab',
    'adalimumab',
    'secukinumab',
    'tildrakizumab',
    'bimekizumab',
    'dupilumab',
    'methotrexate',
    'corticosteroids?',
    'immunotherapy',
    'chemotherapy',
    '(?:IL[- ]?\\d+|TNF) (?:inhibitors?|blockade)',
  ],
  Methods: [
    'single[- ]cell(?: RNA[- ]sequencing)?',
    'scRNA[- ]?seq',
    'RNA[- ]seq(?:uencing)?',
    'spatial transcriptomics',
    'UMAP',
    'Seurat',
    'gene expression',
    'flow cytometry',
    'immunohistochemistry',
    'in[- ]situ hybridi[zs]ation',
    'qPCR',
    'RT[- ]?PCR',
    'pseudotime',
    'deconvolution',
    'proteomics',
    'mass spectrometry',
    'meta-analysis',
    'randomi[sz]ed (?:controlled )?trial',
  ],
}
const stopWords = new Set(
  'investigation measured results discussed describes about after against also among analysis approach associated before between both case cell cells changes clinical cohort comparison data demonstrate demonstrates different disease during early effective effect effects evidence expression first following from genes have here high human identified into levels may methods model more most novel observed only other our outcomes over paper patients performed present previously profiles report research results role samples show shows significant significantly single study studies system target targeted targeting that their these this through time treatment using used value were what where which while with without abstract find findings towards response revealed reveals based potential controls control characterized could would should however individuals state although because subjects there those authors being higher lower groups across level many several via previous group determine multiple'.split(
    ' ',
  ),
)
function getTopics(title, abstract, body) {
  const source = [title, abstract, body]
    .filter(Boolean)
    .map((s) => (/[.!?]$/.test(s) ? s : s + '.'))
    .join(' ')
  const head = (title + ' ' + abstract).toLowerCase().replace(/[.,;:!?()]/g, ' ')
  const titles = title.toLowerCase().replace(/[.,;:!?()]/g, ' ')
  const candidates = new Map()
  const inText = (text, term) => (' ' + text + ' ').includes(' ' + term + ' ')
  const topics = []
  const known = new Set()
  const evidence = (i) => {
    const before = source
      .slice(Math.max(0, i - 125), i)
      .split(/[.?!]\s/)
      .pop()
    const after = source.slice(i, i + 210).split(/(?<=[.?!])\s/)[0]
    return clip((before.length === 125 ? '…' + before.replace(/^\S+\s*/, '') : before) + after, 240)
  }
  function score(name, count) {
    const key = name.toLowerCase()
    return (
      (inText(titles, key) ? 20 : 0) +
      (inText(head, key) ? 10 : 0) +
      Math.min(Math.log(count + 1), 6)
    )
  }
  const rank = (a, b) => b.score - a.score
  for (const [name, patterns] of Object.entries(vocabulary)) {
    const matches = new Map()
    const rx = new RegExp('\\b(?:' + patterns.join('|') + ')(?![\\wα-ω])', 'gi')
    for (const hit of source.matchAll(rx)) {
      const key = hit[0]
        .toLowerCase()
        .replace(/^interleukin/, 'il')
        .replace(/[- ]/g, '')
        .replace(/^(il\d+|tnf|ifn|tgf)(alpha|beta|gamma)/, (_, base, greek) =>
          base + { alpha: 'α', beta: 'β', gamma: 'γ' }[greek],
        )
        .replace(/(cell|blast|cyte|phage)s$/, '$1')
      if (!matches.has(key)) matches.set(key, { name: hit[0], index: hit.index, n: 0 })
      matches.get(key).n++
      hit[0]
        .toLowerCase()
        .split(/\s+/)
        .forEach((w) => known.add(w))
    }
    const found = Array.from(matches.values(), (m) => ({ ...m, score: score(m.name, m.n) }))
      .sort(rank)
      .slice(0, 14)
    if (!found.length) continue
    topics.push({
      name,
      children: found.map((m) => ({ name: m.name, evidence: evidence(m.index) })),
    })
    if (!['Methods', 'Tissues'].includes(name)) {
      const term = found[0]
      candidates.set(term.name, term.score)
    }
  }
  const frequent = new Map()
  for (const m of source
    .slice(0, 7000)
    .matchAll(/\b[A-Za-z][A-Za-z-]{3,}(?:[0-9]+[a-zA-Z]*)?\b/g)) {
    const word = m[0].toLowerCase()
    if (
      stopWords.has(word) ||
      known.has(word) ||
      /^(?:https?|www|figure|table|supplementary|doi|author|journal|copyright|received|accepted|article)$/.test(
        word,
      )
    )
      continue
    if (!frequent.has(word)) frequent.set(word, { name: m[0], index: m.index, n: 0 })
    frequent.get(word).n++
  }
  const extra = Array.from(frequent.values())
    .filter((m) => m.n > 1 || inText(titles, m.name.toLowerCase()))
    .map((m) => ({ ...m, score: score(m.name, m.n) }))
    .sort(rank)
    .slice(0, 8)
  if (extra.length)
    topics.push({
      name: 'Other terms',
      children: extra.map((m) => ({ name: m.name, evidence: evidence(m.index) })),
    })
  const terms = [...candidates]
    .sort((a, b) => b[1] - a[1])
    .filter(([, n]) => n > 10)
    .map(([name]) => name)
    .slice(0, 3)
  for (const term of [
    ...topics
      .filter((x) => x.name === 'Tissues')
      .slice(0, 1)
      .map((x) => x.children[0].name),
    ...extra.map((x) => x.name),
    ...topics.flatMap((x) => x.children.map((y) => y.name)),
  ]) {
    if (terms.length >= 3) break
    if (!terms.includes(term)) terms.push(term)
  }
  return { topics, terms: terms.length ? terms : [clip(title, 90)] }
}

/** Extract a paper locally; title overrides a title detected from a PDF or text. */
export async function parsePaper({ file, title = '', text = '', onProgress } = {}) {
  let doc = { pages: [] }
  if (file) {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf')
      doc = await loadPDF(file, onProgress)
    else if (/\.(txt|md)$/i.test(file.name) || file.type === 'text/plain')
      doc.pages = [clean(await file.text())]
    else throw new Error('Choose a PDF, TXT or Markdown paper.')
  }
  if (clean(text)) doc.pages.push(clean(text))
  const body = doc.pages.join('\n\n')
  const headline = body
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !/^(?:abstract|summary|https?:|doi:)/i.test(l))
  const selected = flat(
    flat(title) ||
      doc.title ||
      headline?.replace(/^(?:#{1,6}\s*|title\s*:\s*)/i, '') ||
      file?.name.replace(/\.[^.]+$/, ''),
  )
  if (!selected || (file && !body.trim() && !flat(title)))
    throw new Error('Add a paper title, paste text or select a readable file.')
  const paperTitle = clip(selected, 350)
  const abstract = getAbstract(body, doc.lead)
  const mainText = flat(body.split(/\n\s*(?:references|bibliography)\s*\n/i)[0])
  const doi = doc.doi || doiIn([paperTitle, mainText.slice(0, 1500)].join(' '))
  return {
    title: paperTitle,
    abstract,
    doi,
    ...getTopics(paperTitle, abstract, mainText),
    captions: getCaptions(doc.pages),
    pages: doc.pages.length,
    source: file?.name || (body ? 'Pasted text' : 'Title only'),
  }
}

export function pubmedURL(queryString) {
  return 'https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(flat(queryString))
}

function plain(s) {
  return flat(
    String(s || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>'),
  )
}

/** Invoke only after the reader chooses to submit this visible query. */
export async function searchRelated(queryString, { signal, excludeDoi = '' } = {}) {
  const query = flat(queryString)
  if (!query) throw new Error('Enter terms to search Europe PMC.')
  const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search')
  url.search = new URLSearchParams({
    query,
    resultType: 'core',
    pageSize: '16',
    format: 'json',
  }).toString()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!resp.ok)
      throw new Error(
        'Europe PMC returned ' + resp.status + '. Try different terms or search PubMed.',
      )
    const data = await resp.json()
    const seen = new Set([flat(excludeDoi).toLowerCase()])
    const papers = []
    for (const r of data.resultList?.result || []) {
      const doi = doiIn(String(r.doi || ''))
      const key = (doi || plain(r.title)).toLowerCase()
      if (!r.title || seen.has(key)) continue
      seen.add(key)
      const path = [r.source, r.id].map(encodeURIComponent).join('/')
      papers.push({
        title: plain(r.title),
        authors: plain(r.authorString),
        year: String(r.pubYear || ''),
        journal: plain(r.journalInfo?.journal?.title || r.journalTitle),
        doi,
        url: doi ? 'https://doi.org/' + doi : 'https://europepmc.org/article/' + path,
        abstract: plain(r.abstractText),
      })
    }
    return papers.slice(0, 12)
  } catch (e) {
    if (signal?.aborted) throw e
    if (e.name === 'AbortError')
      throw new Error('Europe PMC timed out. Try again or search PubMed.')
    if (e instanceof TypeError)
      throw new Error('Europe PMC is unavailable. Check your connection or search PubMed.')
    throw e
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
