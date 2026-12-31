import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'
import readXlsxFile from 'read-excel-file/node'
import {
  fromText,
  parseTable,
  inspectTable,
  defaults,
  subset,
  paired,
  pairedDetail,
  repeated,
  repeatedDetail,
  addGene,
  disp,
  localFigure,
  list,
  layoutLegend,
  wrapTitle,
} from '../src/data.js'
import { parsePaper } from '../src/papers.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const json = (rel) => JSON.parse(read(rel))
const close = (a, b, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) <= tol, `Expected ${a} to be within ${tol} of ${b}`)

// Build a minimal real .xlsx buffer containing explicit text cells (inlineStr) and numeric cells.
function makeXlsx(rows) {
  const colName = (n) => String.fromCharCode(65 + n)
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const sheetRows = rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          if (cell == null) return ''
          const ref = colName(c) + (r + 1)
          if (typeof cell === 'number') return `<c r="${ref}"><v>${cell}</v></c>`
          return `<c r="${ref}" t="inlineStr"><is><t>${esc(cell)}</t></is></c>`
        })
        .join('')
      return `<row r="${r + 1}">${cells}</row>`
    })
    .join('')
  const files = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<sheetData>${sheetRows}</sheetData></worksheet>`,
    ),
  }
  return Buffer.from(zipSync(files))
}

describe('Reference scientific results', () => {
  it('preserves all 35 study panels and Figure 5C statistics', () => {
    const panels = json('src/panels.json')
    assert.equal(panels.length, 35)
    assert.equal(new Set(panels.map((x) => x.id)).size, 35)
    assert.equal(new Set(panels.map((x) => x.sheet)).size, 23)
    const values = panels.flatMap((x) => x.series.flatMap((s) => s.values))
    assert.equal(values.filter(Number.isFinite).length, 8982)

    const fig = panels.find((x) => x.id === '5C')
    const v = subset(null, { ...defaults(), type: 'paper' }, fig)
    assert.deepEqual(
      v.stats.map((s) => s.N),
      [5, 5, 5, 5],
    )
    const means = [27.70050238, 20.865026, 12.95913053, 0.51290691]
    v.stats.forEach((s, i) => close(s.Mean, means[i]))
    const pair = paired(fig, v.series, 0, 1)
    close(pair['Mean change'], -6.83547638)
    close(pair['95% CI lower'], -14.9549, 1e-4)
    close(pair['95% CI upper'], 1.284, 1e-4)
    close(pair.t, -2.3374, 1e-4)
    close(pair['Two-sided p'], 0.079605)
    const rm = repeated(v.series, v.gr)
    close(rm.F, 35.24961488)
    close(rm['Omnibus p'], 3.13865853e-6, 1e-10)
  })

  it('links each figure to the PDF page that holds its artwork', () => {
    const page = (id) => localFigure(json('src/panels.json').find((x) => x.id === id))
    assert.equal(page('1B'), 'data/Francis-2024.pdf#page=3')
    assert.equal(page('2C'), 'data/Francis-2024.pdf#page=4')
    // Pages 8 and 10 hold only the captions of Figures 5 and 6.
    assert.equal(page('5C'), 'data/Francis-2024.pdf#page=7')
    assert.equal(page('6D'), 'data/Francis-2024.pdf#page=9')
    assert.equal(page('S5G'), 'data/Supplement.pdf#page=7')
  })

  it('discloses known differences between the workbook and the article', () => {
    const note = (id) => json('src/panels.json').find((x) => x.id === id).note
    assert.match(note('6A'), /19 .*20/)
    assert.match(note('6B'), /seven placebo pairs and six .*opposite/)
    assert.match(note('6D'), /Five of the nine points/)
    assert.match(note('S6C'), /must not be treated as independent patients/)
  })

  it('preserves P4 counts, cluster 0, lazy FOXP3, and provenance separation', async () => {
    const meta = json('docs/data/expression/index.json')
    const ds = fromText(read('docs/data/cells.csv'), 'P4', {
      meta,
      id: 'data',
      base: path.join(root, 'docs/data'),
    })
    assert.equal(ds.rows.length, 11516)
    assert.ok(!ds.numbers.includes('barcode'))
    assert.ok(!ds.numbers.includes('cluster'))
    assert.ok(ds.groupable.includes('cluster'))
    const c = defaults(ds)
    const u = subset(ds, c)
    assert.equal(u.rows.length, 11102)
    assert.equal(u.groups.length, 17)
    assert.equal(u.scope.total, 11516)
    assert.equal(u.scope.analysisExcluded, 414)
    assert.equal(u.scope.userExcluded, 0)
    assert.deepEqual(u.scope.userFilters, [])

    const noZero = subset(ds, { ...c, hidden: ['0'] })
    assert.equal(noZero.rows.length, 9369)
    assert.equal(noZero.scope.analysisExcluded, 414)
    assert.equal(noZero.scope.excludedGroups, 1733)
    assert.equal(noZero.scope.userFilters.length, 1)

    const onlyZero = subset(ds, { ...c, hidden: u.all.filter((g) => g !== '0') })
    assert.equal(onlyZero.rows.length, 1733)

    const qc = subset(ds, { ...c, type: 'qc' })
    assert.deepEqual(
      qc.groups.map((g) => g.rows.length),
      [11102, 414],
    )
    assert.equal(qc.scope.missingCoords, 0)

    for (const [g, n] of [
      ['WNT5A', 1162],
      ['IL24', 168],
      ['IL36G', 302],
    ]) {
      assert.equal(u.rows.filter((r) => r[g] > 0).length, n)
    }

    const origFetch = globalThis.fetch
    try {
      globalThis.fetch = async (file) => new Response(fs.readFileSync(file))
      const next = await addGene(ds, 'FOXP3')
      assert.equal(next.rows.filter((r) => r.FOXP3 > 0).length, 31)
      assert.ok(next.rows.filter((r) => r.cluster == null).every((r) => r.FOXP3 == null))
    } finally {
      globalThis.fetch = origFetch
    }
  })
})

describe('Imported paper text', () => {
  const terms = async (text) => {
    const paper = await parsePaper({ title: 'Cytokines in skin', text })
    return paper.topics
      .find((x) => x.name === 'Cytokines and chemokines')
      .children.map((x) => x.name)
  }

  it('keeps Greek-letter cytokines distinct', async () => {
    const found = await terms(
      'Abstract\nTGF-β signaling, IFN-γ and IFN-α (type I), IL-1α, IL-1β, IL-36γ, TNF-α and IL-17A rose. IFN (all types) fell.',
    )
    for (const name of ['TGF-β', 'IFN-γ', 'IFN-α', 'IFN', 'IL-1α', 'IL-1β', 'IL-36γ', 'TNF-α', 'IL-17A'])
      assert.ok(found.includes(name), name + ' missing from ' + found.join(', '))
  })

  it('groups spelled-out and symbol forms and still matches CD4+ and plurals', async () => {
    const found = await terms('Abstract\nTNF-α and TNF-alpha, IL-1beta and IL-1β.')
    assert.equal(found.length, 2)
    const paper = await parsePaper({ title: 'Skin', text: 'CD4+ cells met neutrophils.' })
    const names = paper.topics.flatMap((x) => x.children.map((y) => y.name))
    assert.ok(names.includes('CD4'))
    assert.ok(names.includes('neutrophils'))
  })

  it('does not read a sentence that starts with Summary as the abstract', async () => {
    const body = 'Results\nSummary statistics were computed with R and plotted by group.'
    const paper = await parsePaper({ title: 'A study', text: body })
    assert.doesNotMatch(paper.abstract || '', /^statistics were/)
    const real = await parsePaper({ title: 'A study', text: 'Summary: Skin cells changed.\n\nMore' })
    assert.match(real.abstract, /^Skin cells changed/)
  })
})

describe('Identifier preservation during table import', () => {
  it('preserves barcode text in identifiers.csv and excludes it from numbers', () => {
    const text = [
      'barcode,cluster,UMAP_1,UMAP_2,nFeature_RNA,percent.mt',
      '001,A,0,0,500,20',
      '002,B,2,1,750,21',
      '003,B,2,1,800,',
    ].join('\n')
    const d = fromText(text, 'identifiers.csv')
    assert.deepEqual(
      d.rows.map((r) => r.barcode),
      ['001', '002', '003'],
    )
    assert.ok(!d.numbers.includes('barcode'))
    assert.ok(d.groupable.includes('barcode'))
    assert.equal(d.idField, 'barcode')
    assert.deepEqual(d.numbers, ['UMAP_1', 'UMAP_2', 'nFeature_RNA', 'percent.mt'])
    assert.equal(d.rows[0].UMAP_1, 0)
    assert.equal(d.rows[2]['percent.mt'], null)
    const barcodeSchema = d.schema.find((s) => s.field === 'barcode')
    assert.equal(barcodeSchema.type, 'text')
    assert.equal(barcodeSchema.ambiguous, true)
  })

  it('distinguishes 001 versus 1, long unsafe integers, and mixed IDs', () => {
    const csvText = [
      'barcode,sample_code,long_id,mixed_id,cluster,val',
      '001,001,9007199254740992,001,0,0',
      '1,1,9007199254740993,1,1,-3.5',
      '0001,010,12345678901234567890,A03,0,2.5e-4',
    ].join('\n')
    const d = fromText(csvText, 'edge-ids.csv')
    assert.deepEqual(
      d.rows.map((r) => r.barcode),
      ['001', '1', '0001'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.sample_code),
      ['001', '1', '010'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.long_id),
      ['9007199254740992', '9007199254740993', '12345678901234567890'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.mixed_id),
      ['001', '1', 'A03'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.cluster),
      ['0', '1', '0'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.val),
      [0, -3.5, 0.00025],
    )
    assert.deepEqual(d.numbers, ['val'])
    assert.equal(list(d.rows, 'barcode').length, 3)
    assert.equal(list(d.rows, 'sample_code').length, 3)
    assert.equal(d.schema.find((s) => s.field === 'long_id').canBeNumber, false)
  })

  it('handles quoted CSV, TSV with missing trailing cells, and real human gene names', () => {
    const quoted = [
      '"barcode","IDS","SRR","ID1","score","missing_col"',
      '"001","0","1.5","-2.25","1e-3","NA"',
      '"1","2.5","0","+0.5",".25","NULL"',
    ].join('\n')
    const d1 = fromText(quoted, 'quoted.csv')
    assert.deepEqual(
      d1.rows.map((r) => r.barcode),
      ['001', '1'],
    )
    assert.deepEqual(d1.numbers, ['IDS', 'SRR', 'ID1', 'score'])
    assert.deepEqual(
      d1.rows.map((r) => r.missing_col),
      [null, null],
    )

    const tsv = [
      'barcode\tcluster\tUMAP_1\tUMAP_2\tnFeature_RNA\tpercent.mt',
      '001\t0\t0\t0\t500\t20',
      '002\t1\t1.5\t-0.5\t600\t',
    ].join('\n')
    const d2 = fromText(tsv, 'sample.tsv')
    assert.deepEqual(
      d2.rows.map((r) => r.barcode),
      ['001', '002'],
    )
    assert.deepEqual(
      d2.rows.map((r) => r.cluster),
      ['0', '1'],
    )
    assert.equal(d2.rows[1]['percent.mt'], null)
  })

  it('preserves XLSX text cells and never guesses lost digits for workbook numbers', async () => {
    const buf = makeXlsx([
      ['barcode', 'text_tag', 'numeric_id', 'Gene1'],
      ['001', '1', 1, 10],
      ['1', '2', 2, 20.5],
      ['9007199254740993', '3', 3, 0],
    ])
    const rows = await readXlsxFile(buf)
    const d = parseTable(rows, 'test.xlsx · Data', { typed: true })
    assert.deepEqual(
      d.rows.map((r) => r.barcode),
      ['001', '1', '9007199254740993'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.text_tag),
      ['1', '2', '3'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.numeric_id),
      ['1', '2', '3'],
    )
    assert.deepEqual(d.numbers, ['Gene1'])
    assert.match(
      d.schema.find((s) => s.field === 'numeric_id').reason,
      /leading zeros cannot be recovered/i,
    )
    assert.equal(d.schema.find((s) => s.field === 'text_tag').ambiguous, true)

    // User can override an ambiguous column to numeric while unsafe int stays text
    const overridden = parseTable(rows, 'test.xlsx · Data', {
      typed: true,
      overrides: { text_tag: 'number', barcode: 'number' },
    })
    assert.ok(overridden.numbers.includes('text_tag'))
    assert.deepEqual(
      overridden.rows.map((r) => r.text_tag),
      [1, 2, 3],
    )
    assert.ok(!overridden.numbers.includes('barcode'))
  })

  it('inspects columns consistently with parseTable', () => {
    const info = inspectTable(
      [
        ['batch', 'score'],
        ['1', '10'],
        ['2', '20'],
      ],
      { typed: false },
    )
    assert.equal(info.rowCount, 2)
    assert.equal(info.schema[0].type, 'text')
    assert.equal(info.schema[0].ambiguous, true)
    assert.equal(info.schema[1].type, 'number')
    assert.equal(info.schema[1].ambiguous, false)
  })

  it('blocks numeric override for unsafe integers even with leading zeros', () => {
    const csvText = [
      'id_col,neg_id',
      '09007199254740993,-09007199254740993',
      '09007199254740992,-09007199254740992',
    ].join('\n')
    const info = inspectTable(
      csvText.split('\n').map((line) => line.split(',')),
      { typed: false },
    )
    assert.equal(info.schema[0].canBeNumber, false)
    assert.equal(info.schema[0].type, 'text')
    assert.equal(info.schema[1].canBeNumber, false)
    assert.equal(info.schema[1].type, 'text')

    const d = fromText(csvText, 'unsafe-leading-zero.csv', {
      overrides: { id_col: 'number', neg_id: 'number' },
    })
    assert.deepEqual(d.numbers, [])
    assert.deepEqual(
      d.rows.map((r) => r.id_col),
      ['09007199254740993', '09007199254740992'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.neg_id),
      ['-09007199254740993', '-09007199254740992'],
    )
  })

  it('keeps zero-padded fixed-width decimals numeric while preserving integer-like leading-zero IDs', () => {
    const csvText = [
      'barcode,cluster,nFeature_RNA,percent.mt,code,neg_code,padded_val',
      '001,0,500,05.25,00,-01,00.50',
      '002,1,600,20.00,01,-02,09.75',
    ].join('\n')
    const d = fromText(csvText, 'padded-decimals.csv')
    assert.deepEqual(d.qc, ['nFeature_RNA', 'percent.mt'])
    assert.deepEqual(d.numbers, ['nFeature_RNA', 'percent.mt', 'padded_val'])
    assert.deepEqual(
      d.rows.map((r) => r['percent.mt']),
      [5.25, 20],
    )
    assert.deepEqual(
      d.rows.map((r) => r.padded_val),
      [0.5, 9.75],
    )
    assert.deepEqual(
      d.rows.map((r) => r.barcode),
      ['001', '002'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.code),
      ['00', '01'],
    )
    assert.deepEqual(
      d.rows.map((r) => r.neg_code),
      ['-01', '-02'],
    )
  })

  it('guards invalid Date cells cleanly and avoids prototype lookups in disp', () => {
    const d = parseTable(
      [
        ['label', 'when', 'val'],
        ['a', new Date(NaN), 1],
        ['b', new Date('2024-01-15T00:00:00Z'), 2],
      ],
      'dates.xlsx',
      { typed: true },
    )
    assert.equal(d.rows[0].when, null)
    assert.equal(d.rows[1].when, '2024-01-15')

    assert.equal(disp('valueOf'), 'valueOf')
    assert.equal(disp('toString'), 'toString')
    assert.equal(disp('constructor'), 'constructor')
    assert.equal(disp('percent.mt'), 'Mitochondrial RNA (%)')
    assert.equal(disp('@'), 'All rows')
  })
})

describe('Repeated-measures ANOVA and paired t-test boundaries', () => {
  it('returns F = 0 and Omnibus p = 1 for valid zero-effect data', () => {
    const z = repeated([{ values: [1, 3] }, { values: [3, 1] }], [{ i: 0 }, { i: 1 }])
    assert.equal(z.Patients, 2)
    assert.equal(z.Conditions, 2)
    assert.equal(z['Condition df'], 1)
    assert.equal(z['Residual df'], 1)
    assert.equal(z.F, 0)
    assert.equal(z['Omnibus p'], 1)

    // Floating-point decimal zero effect
    const zfp = repeated(
      [{ values: [0.1, 0.2, 0.3] }, { values: [0.2, 0.3, 0.1] }, { values: [0.3, 0.1, 0.2] }],
      [{ i: 0 }, { i: 1 }, { i: 2 }],
    )
    assert.equal(zfp.F, 0)
    assert.equal(zfp['Omnibus p'], 1)
  })

  it('preserves tiny nonzero tail probabilities and avoids NaN for very small nonzero F', () => {
    const strong = repeated(
      [
        { values: [0, 1000] },
        { values: [0.001, 1000.002] },
        { values: [0.002, 1000.001] },
        { values: [0.003, 1000.004] },
      ],
      [{ i: 0 }, { i: 1 }],
    )
    assert.ok(strong.F > 1e10)
    assert.ok(Number.isFinite(strong['Omnibus p']) && strong['Omnibus p'] > 0 && strong['Omnibus p'] < 1e-12)

    const tiny = repeated(
      [
        { values: [0, 100 + 1e-9] },
        { values: [100, 0] },
      ],
      [{ i: 0 }, { i: 1 }],
    )
    assert.ok(Number.isFinite(tiny.F) && tiny.F >= 0)
    assert.ok(Number.isFinite(tiny['Omnibus p']) && tiny['Omnibus p'] > 0.99 && tiny['Omnibus p'] <= 1)
  })

  it('distinguishes insufficient data from zero residual variance and handles missing pairs', () => {
    // Fewer than 2 conditions
    const oneCond = repeatedDetail([{ values: [1, 3] }, { values: [3, 1] }], [{ i: 0 }])
    assert.equal(oneCond.result, null)
    assert.equal(oneCond.reason, 'insufficient_conditions')

    // Fewer than 2 complete patients (including after missing-pair exclusion)
    const onePatient = repeatedDetail(
      [{ values: [1, 3] }, { values: [3, null] }],
      [{ i: 0 }, { i: 1 }],
    )
    assert.equal(onePatient.result, null)
    assert.equal(onePatient.reason, 'insufficient_patients')

    // Complete-case selection drops incomplete row and evaluates remaining complete pairs
    const completeCase = repeated(
      [{ values: [1, 3] }, { values: [5, null] }, { values: [3, 1] }],
      [{ i: 0 }, { i: 1 }],
    )
    assert.equal(completeCase.Patients, 2)
    assert.equal(completeCase.F, 0)
    assert.equal(completeCase['Omnibus p'], 1)

    // Zero residual variance: identical slopes (exact and floating point) and all-constant
    for (const mat of [
      [{ values: [1, 3] }, { values: [2, 4] }],
      [{ values: [0.1, 0.3] }, { values: [0.2, 0.4] }],
      [{ values: [5, 5] }, { values: [5, 5] }],
    ]) {
      const d = repeatedDetail(mat, [{ i: 0 }, { i: 1 }])
      assert.equal(d.result, null)
      assert.equal(d.reason, 'zero_residual')
      assert.equal(repeated(mat, [{ i: 0 }, { i: 1 }]), null)
    }

    // Paired t-test boundaries
    assert.equal(pairedDetail(null, [{ values: [1, 3] }], 0, 0).reason, 'insufficient_conditions')
    assert.equal(pairedDetail(null, [{ values: [1, 3] }, { values: [2, null] }], 0, 1).reason, 'insufficient_pairs')
    assert.equal(pairedDetail(null, [{ values: [0.1, 0.4] }, { values: [0.2, 0.5] }], 0, 1).reason, 'zero_variance')
    const pZero = paired(null, [{ values: [1, 3] }, { values: [3, 1] }], 0, 1)
    assert.equal(pZero.t, 0)
    assert.equal(pZero['Two-sided p'], 1)
  })

  it('clamps pairedDetail p-values to [0, 1] near zero t and preserves tiny tail p for large |t|', () => {
    for (const [half, eps] of [
      [5, 1e-12],
      [50, 1e-10],
    ]) {
      const nearZeroSeries = [
        ...Array.from({ length: half }, () => ({ values: [0, 1] })),
        ...Array.from({ length: half }, () => ({ values: [1, 0] })),
        { values: [0, eps] },
      ]
      const res = pairedDetail(null, nearZeroSeries, 0, 1)
      assert.equal(res.ok, true)
      assert.ok(Math.abs(res.result.t) > 0 && Math.abs(res.result.t) < 1)
      assert.ok(
        Number.isFinite(res.result['Two-sided p']) &&
          res.result['Two-sided p'] > 0.999999 &&
          res.result['Two-sided p'] <= 1,
        `Expected Two-sided p in (0.999999, 1], got ${res.result['Two-sided p']}`,
      )
    }

    // Large |t| (df = 1): studentt.cdf underflows to 0 at t >= 1e8, whereas F(1/t^2, df, 1) preserves tail precision
    const hugeT = pairedDetail(
      null,
      [
        { values: [0, 1e8] },
        { values: [0, 1e8 + 1] },
      ],
      0,
      1,
    )
    assert.equal(hugeT.ok, true)
    assert.ok(hugeT.result.t > 1e8)
    assert.ok(
      Number.isFinite(hugeT.result['Two-sided p']) &&
        hugeT.result['Two-sided p'] > 0 &&
        hugeT.result['Two-sided p'] < 1e-8,
      `Expected tiny positive p for huge t, got ${hugeT.result['Two-sided p']}`,
    )
    // Exact Cauchy tail for df = 1: P(|T_1| >= t) = 2 / pi * atan(1/t) ~ 2 / (pi * t)
    close(hugeT.result['Two-sided p'], 2 / (Math.PI * hugeT.result.t), 1e-13)

    // Matches repeated-measures ANOVA when k = 2 across large |t|
    const strongSeries = [
      { values: [0, 1000] },
      { values: [0.001, 1000.002] },
      { values: [0.002, 1000.001] },
      { values: [0.003, 1000.004] },
    ]
    const pStrong = paired(null, strongSeries, 0, 1)
    const rmStrong = repeated(strongSeries, [{ i: 0 }, { i: 1 }])
    assert.ok(pStrong['Two-sided p'] > 0 && pStrong['Two-sided p'] < 1e-12)
    close(pStrong['Two-sided p'], rmStrong['Omnibus p'], 1e-24)
  })
})

describe('Observation filtering, missing values, and QC consistency', () => {
  const fixture = fromText(
    [
      'barcode,cluster,UMAP_1,UMAP_2,nFeature_RNA,percent.mt',
      '001,A,0,0,500,20',
      '002,B,2,1,750,21',
      '003,B,2,1,800,',
    ].join('\n'),
    'identifiers.csv',
  )

  it('shows all 3 custom UMAP rows by default without silent QC filtering', () => {
    const c = defaults(fixture)
    assert.equal(c.qcFilter, false)
    const u = subset(fixture, c)
    assert.equal(u.rows.length, 3)
    assert.deepEqual(
      u.rows.map((r) => r.barcode),
      ['001', '002', '003'],
    )
    assert.equal(u.scope.total, 3)
    assert.equal(u.scope.excludedTotal, 0)
    assert.deepEqual(u.scope.qcSummary, {
      pass: 1,
      above: 1,
      missingMt: 1,
      missingFeat: 0,
      missingEither: 1,
    })
  })

  it('excludes both above-cutoff and missing-MT rows when custom QC filter is enabled', () => {
    const c = { ...defaults(fixture), qcFilter: true, mt: 20 }
    for (const type of ['umap', 'bars', 'box', 'dots']) {
      const v = subset(fixture, { ...c, type })
      assert.deepEqual(
        v.rows.map((r) => r.barcode),
        ['001'],
        `Consistent QC policy in ${type}`,
      )
      assert.equal(v.scope.total, 3)
      assert.equal(v.scope.shown, 1)
      assert.equal(v.scope.excludedMt, 1)
      assert.equal(v.scope.missingQcMt, 1)
      assert.equal(v.scope.userExcluded, 2)
      assert.ok(v.scope.userFilters.some((f) => /20%/.test(f)))
    }
  })

  it('never labels missing QC as Pass in Cell quality view', () => {
    const v = subset(fixture, { ...defaults(fixture), type: 'qc' })
    assert.deepEqual(
      v.rows.map((r) => r.barcode),
      ['001', '002'],
    )
    assert.deepEqual(
      v.groups.map((g) => [g.name, g.rows.length]),
      [
        ['Pass', 1],
        ['Above cutoff', 1],
      ],
    )
    assert.equal(v.scope.missingCoords, 1)
    assert.deepEqual(v.scope.missingCoordFields, ['percent.mt'])
    assert.equal(v.getGroup(fixture.rows[2]), 'Missing QC')
  })

  it('handles missing values symmetrically in gene-window and feature filters', () => {
    const d = fromText(
      [
        'barcode,cluster,UMAP_1,UMAP_2,nFeature_RNA,percent.mt',
        '001,A,0,0,500,10',
        '002,B,1,1,,10',
      ].join('\n'),
      'missing-feat.csv',
    )
    const hiOnly = subset(d, { ...defaults(d), hi: '1000' })
    assert.deepEqual(
      hiOnly.rows.map((r) => r.barcode),
      ['001'],
    )
    assert.equal(hiOnly.scope.missingGeneCount, 1)

    const loOnly = subset(d, { ...defaults(d), lo: '100' })
    assert.deepEqual(
      loOnly.rows.map((r) => r.barcode),
      ['001'],
    )
    assert.equal(loOnly.scope.missingGeneCount, 1)

    // Feature filter does not filter until min or max is specified
    const noBound = subset(fixture, { ...defaults(fixture), filter: 'percent.mt', min: '', max: '' })
    assert.equal(noBound.rows.length, 3)

    const bounded = subset(fixture, { ...defaults(fixture), filter: 'percent.mt', min: '', max: '20' })
    assert.deepEqual(
      bounded.rows.map((r) => r.barcode),
      ['001'],
    )
    assert.equal(bounded.scope.excludedFeature, 1)
    assert.equal(bounded.scope.missingFeature, 1)
  })

  it('guards addGene cleanly on custom tables without expression metadata', async () => {
    await assert.rejects(() => addGene(fixture, 'FOXP3'), /not present/i)
  })

  it('ignores whitespace-only numeric filter bounds in subset instead of coercing to 0', () => {
    const ws = subset(fixture, {
      ...defaults(fixture),
      lo: '   ',
      hi: ' \t ',
      filter: 'percent.mt',
      min: '  ',
      max: '\n ',
      mt: '   ',
      qcFilter: true,
    })
    assert.equal(ws.rows.length, 3)
    assert.equal(ws.scope.excludedGeneWindow, 0)
    assert.equal(ws.scope.excludedFeature, 0)
    assert.equal(ws.scope.excludedMt, 0)
    assert.deepEqual(ws.scope.userFilters, [])

    const zeroHi = subset(fixture, { ...defaults(fixture), hi: '0' })
    assert.equal(zeroHi.rows.length, 0)
    assert.equal(zeroHi.scope.excludedGeneWindow, 3)
  })
})

describe('Chart legend and title layout at narrow widths', () => {
  it('retains all legend entries without a 7-row cap for S1B and many long groups', () => {
    const panels = json('src/panels.json')
    const s1b = panels.find((p) => p.id === 'S1B')
    const names = s1b.series.map((s) => s.name)
    const narrow = layoutLegend(names, 344, true)
    assert.equal(narrow.items.length, names.length)
    assert.ok(narrow.rows <= 7, `Flow packing keeps S1B compact (${narrow.rows} rows)`)

    const manyLong = Array.from({ length: 24 }, (_, i) => `Inflammatory fibroblast cluster ${i + 1}`)
    const packed = layoutLegend(manyLong, 344, true)
    assert.equal(packed.items.length, 24)
    assert.ok(packed.rows > 7, 'Allows more than 7 rows instead of truncating legend items')
    assert.ok(packed.items.every((item) => item.x >= 15 && item.x < 344))
  })

  it('wraps long titles cleanly for narrow viewports', () => {
    const wrapped = wrapTitle(
      'Single-cell analysis of inflammatory fibroblast resolution in psoriasis lesions',
      320,
      18,
    )
    assert.equal(wrapped.lines.length, 2)
    assert.ok(wrapped.size >= 11)
  })

  it('normalizes whitespace and ellipsizes overlong first words in wrapTitle without duplication', () => {
    assert.deepEqual(wrapTitle('   \t\n ', 200, 18), { lines: [], size: 18 })
    assert.deepEqual(wrapTitle('', 200, 18), { lines: [], size: 18 })

    const spaced = wrapTitle('Alpha   beta   gamma   delta   epsilon   zeta', 200, 18)
    assert.deepEqual(spaced.lines, ['Alpha beta gamma delta epsilon', 'zeta'])

    const leading = wrapTitle(
      '  A very long   chart title   that definitely needs to wrap onto two lines here',
      250,
      18,
    )
    assert.equal(leading.lines.length, 2)
    assert.ok(!/\s{2,}/.test(leading.lines.join(' ')))
    assert.ok(leading.lines[1].startsWith('that ') || leading.lines[1].startsWith('definitely '))

    const overlongFirst = wrapTitle('SupercalifragilisticexpialidociousSecondWord short', 200, 18)
    assert.equal(overlongFirst.lines.length, 2)
    assert.ok(overlongFirst.lines[0].length <= 30 && overlongFirst.lines[0].endsWith('…'))
    assert.equal(overlongFirst.lines[1], 'short')

    const singleOverlong = wrapTitle('SupercalifragilisticexpialidociousSecondWord', 200, 18)
    assert.equal(singleOverlong.lines.length, 1)
    assert.ok(singleOverlong.lines[0].length <= 30 && singleOverlong.lines[0].endsWith('…'))
  })

  it('spaces wide-glyph uppercase legend labels cleanly while keeping S1B, S3G, and S5B compact', () => {
    const panels = json('src/panels.json')
    for (const id of ['S1B', 'S3G', 'S5B']) {
      const names = panels.find((p) => p.id === id).series.map((s) => s.name)
      for (const W of [344, 320]) {
        const res = layoutLegend(names, W, true)
        assert.equal(res.items.length, names.length)
        assert.ok(res.rows <= 6, `${id} at ${W}px should stay compact (${res.rows} rows)`)
        assert.ok(res.items.every((it) => it.text === it.name))
      }
    }

    const wide = Array.from({ length: 16 }, (_, i) => `WWMM_${String(i + 1).padStart(2, '0')}_MWMWMWMWMW`)
    const desktop = layoutLegend(wide, 700, false)
    assert.equal(desktop.items.length, 16)
    const sameRow = desktop.items.filter((it) => it.row === 0)
    assert.ok(sameRow.length >= 2)
    // Actual Inter/Arial text width for WWMM_01_MWMWMWMWMW at 11.5px is ~173px + 15px dot offset = ~188px
    assert.ok(
      sameRow[1].x - sameRow[0].x >= 200,
      `Expected wide uppercase legend advance >= 200px, got ${sameRow[1].x - sameRow[0].x}`,
    )

    const narrow = layoutLegend(wide, 344, true)
    assert.equal(narrow.items.length, 16)
    assert.equal(narrow.items[1].row, 1, 'Wide 18-char uppercase items should wrap 1-per-row at 344px')

    const veryLongWide = layoutLegend(['W'.repeat(50)], 344, true)
    assert.ok(veryLongWide.items[0].text.endsWith('…'))
    assert.ok(veryLongWide.items[0].text.length <= 30)
  })
})
