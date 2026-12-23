import React, { useState } from 'react'
import { Select, CheckBox } from './Controls'
import { csv } from './data'
import { Download, ArrowUpRight } from 'lucide-react'

const tables = [
  {
    title: '1 · Patient demographics',
    page: 12,
    note: 'The table reports age and PASI as means with SD in parentheses. M and F follow the categories reported by the authors.',
    fields: [
      'Cohort',
      'Patients',
      'Age (years)',
      'Sex',
      'Comorbidity',
      'Baseline PASI',
      'Biologic naïve',
    ],
    rows: [
      ['Discovery · scRNA-seq', 5, '30.1 (9.6)', '5 M', 'None', '23.8 (9.9)', 'Yes'],
      ['Validation · RNA-scope', 3, '41.3 (10.1)', '2 M, 1 F', 'None', '27.7 (11.7)', 'Yes'],
    ],
  },
  {
    title: '2 · Sequencing summary',
    page: 13,
    note: 'Entries are the published means with SD in parentheses. These cohort summaries are separate from the P4 reanalysis.',
    fields: ['Skin', 'Visit', 'Cells per sample', 'Reads per cell', 'Genes per cell'],
    rows: [
      ['Non-lesional', 'Day 0', '8,970 (1,325)', '6,967 (4,427)', '1,900 (776)'],
      ['Lesional', 'Day 0', '8,382 (1,583)', '7,134 (5,384)', '1,953 (921)'],
      ['Lesional', 'Day 3', '7,906 (1,522)', '7,138 (5,552)', '1,886 (902)'],
      ['Lesional', 'Day 14', '7,653 (2,384)', '7,022 (4,779)', '1,944 (875)'],
    ],
  },
]
export default function StudyTables() {
  const [id, I] = useState(1),
    [hidden, H] = useState([])
  const t = tables[id],
    fields = t.fields.filter((f) => !hidden.includes(f)),
    rows = t.rows.map((r) => Object.fromEntries(t.fields.map((k, i) => [k, r[i]])))
  return (
    <section className="studytable panel">
      <Select
        label="Supplementary table"
        value={id}
        change={(k) => {
          I(+k)
          H([])
        }}
        options={tables.map((x, i) => [i, x.title])}
      />
      <div className="actions">
        {t.fields.map((k) => (
          <CheckBox
            key={k}
            label={k}
            checked={!hidden.includes(k)}
            onChange={(x) => H(x ? hidden.filter((f) => f !== k) : [...hidden, k])}
          />
        ))}
      </div>
      {fields.length ? (
        <div className="overflow">
          <table>
            <thead>
              <tr>
                {fields.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {fields.map((k) => (
                    <td key={k}>{r[k]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Select a column to show the table.</p>
      )}
      <p className="note">{t.note}</p>
      <div className="actions">
        <button
          className="btn"
          disabled={!fields.length}
          onClick={() => csv('Supplementary-table-' + (id + 1), rows, fields)}
        >
          <Download />
          Export CSV
        </button>
        <a href={'data/Supplement.pdf#page=' + t.page} target="_blank" rel="noreferrer">
          Original table <ArrowUpRight />
        </a>
      </div>
    </section>
  )
}
