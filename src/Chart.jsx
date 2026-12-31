import React, { useLayoutEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import {
  palettes,
  gradients,
  disp,
  num,
  tidy,
  saveFile,
  summary,
  ellipsize,
  layoutLegend,
  wrapTitle,
} from './data'

const font = 'Inter Variable, Arial, sans-serif',
  ink = '#161d27'
function textWidth(text, size) {
  let w = 0
  for (const ch of String(text ?? '')) {
    if (ch === 'W' || ch === 'M') w += 0.98
    else if (ch === '…') w += 0.95
    else if (ch === 'I' || ch === 'J') w += 0.38
    else if (ch >= 'A' && ch <= 'Z') w += 0.74
    else if (ch === 'w' || ch === 'm') w += 0.85
    else if ('iljftr'.includes(ch)) w += 0.35
    else if (ch >= 'a' && ch <= 'z') w += 0.58
    else if (ch >= '0' && ch <= '9') w += 0.6
    else if (" .,:;'\"|!()[]-/".includes(ch)) w += 0.34
    else w += 0.68
  }
  return w * size
}
function label(s, x, y, t, size = 13, anchor = 'middle', color = ink, weight = 450) {
  return s
    .append('text')
    .attr('x', x)
    .attr('y', y)
    .attr('fill', color)
    .attr('text-anchor', anchor)
    .attr('font-size', size)
    .attr('font-weight', weight)
    .text(t)
}
function pathLine(s, x, y, X, Y, color = ink, width = 1.3) {
  return s
    .append('line')
    .attr('x1', x)
    .attr('x2', X)
    .attr('y1', y)
    .attr('y2', Y)
    .attr('stroke', color)
    .attr('stroke-width', width)
}
function extent(a) {
  let [min, max] = d3.extent(a)
  if (!Number.isFinite(min)) return [0, 1]
  const pad = (max - min || Math.abs(max) || 1) * 0.055
  return [min - pad, max + pad]
}
function point(s, x, y, r, color, tip) {
  const pt = s.append('circle').attr('cx', x).attr('cy', y).attr('r', r).attr('fill', color)
  if (tip) pt.append('title').text(tip)
  return pt
}
function box(s, x, y, w, a, col, name) {
  const d = summary(name, a)
  if (!d.N) return
  const b = s.append('g')
  b.append('title').text(
    name +
      '\n' +
      Object.entries(d)
        .slice(1)
        .map(([k, v]) => k + '  ' + tidy(v))
        .join('\n'),
  )
  pathLine(b, x, y(d.Min), x, y(d.Max), col, 1.6)
  for (let v of [d.Min, d.Max]) pathLine(b, x - w / 4, y(v), x + w / 4, y(v), col, 1.8)
  b.append('rect')
    .attr('x', x - w / 2)
    .attr('y', y(d.Q3))
    .attr('width', w)
    .attr('height', Math.max(1, y(d.Q1) - y(d.Q3)))
    .attr('fill', 'white')
    .attr('stroke', col)
    .attr('stroke-width', 2)
  b.append('rect')
    .attr('x', x - w / 2)
    .attr('y', y(d.Q3))
    .attr('width', w)
    .attr('height', y(d.Q1) - y(d.Q3))
    .attr('fill', col)
    .attr('opacity', 0.25)
  pathLine(b, x - w / 2, y(d.Median), x + w / 2, y(d.Median), ink, 2)
}
export function saveChart(kind, filename) {
  const node = document.querySelector('.plot-svg')
  if (!node) return
  const clone = node.cloneNode(true)
  const v = node.viewBox.baseVal
  clone.setAttribute('width', v.width)
  clone.setAttribute('height', v.height)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.removeAttribute('style')
  clone
    .querySelectorAll('text,g[font-family]')
    .forEach((n) => n.setAttribute('font-family', 'Arial, sans-serif'))
  const xml = new XMLSerializer().serializeToString(clone)
  if (kind === 'svg') return saveFile(filename + '.svg', xml, 'image/svg+xml;charset=utf-8')
  const img = new Image(),
    url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
  img.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 3200
    canvas.height = Math.round((3200 * v.height) / v.width)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((b) => saveFile(filename + '.png', b, 'image/png'), 'image/png')
    URL.revokeObjectURL(url)
  }
  img.onerror = () => URL.revokeObjectURL(url)
  img.src = url
}
export function Chart({ view: v, c, p, controls }) {
  const holder = useRef(null),
    svg = useRef(null),
    tt = useRef(null)
  const [dim, setDim] = useState([0, 0])
  useLayoutEffect(() => {
    const el = holder.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width && rect.height) setDim([Math.round(rect.width), Math.round(rect.height)])
    const ro = new ResizeObserver(([e]) =>
      setDim([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]),
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [width, height] = dim
  useLayoutEffect(() => {
    if (!svg.current || !width || !height) return
    const s = d3.select(svg.current)
    s.selectAll('*').remove()
    s.on('.zoom', null).on('.tip', null)
    s.property('__zoom', d3.zoomIdentity)
    const W = Math.max(344, width),
      H = Math.max(350, height),
      compact = W < 520,
      fs = compact ? 10.5 : Math.min(17, Math.max(13, W / 49))
    const paper = c.type === 'paper',
      qc = c.type === 'qc',
      dots = c.type === 'dots',
      scatter = ['umap', 'qc', 'scatter'].includes(c.type)
    const continuous = scatter && !qc && c.color !== 'group',
      isBar = c.type === 'bars'
    const style = paper ? (c.style === 'original' ? p.kind : c.style) : c.type
    const colors = qc ? ['#1E90FF', '#FFA500'] : palettes[c.palette]
    const color = (name) => colors[Math.max(0, v.all.indexOf(name)) % colors.length]
    const title =
      c.title ||
      (qc ? (c.reference ? 'Psoriasis Skin – Cell Quality' : 'Cell quality') : paper ? p.title : '')
    const titleLayout = wrapTitle(title, W - 24, 18)
    const legend =
      !continuous &&
      c.legend &&
      !dots &&
      style !== 'rank' &&
      !(paper && (style === 'bar' || style === 'box'))
    const legendNames = paper ? v.series.map((s) => s.name) : v.groups.map((g) => g.name)
    const legendLayout = legend ? layoutLegend(legendNames, W, compact) : { items: [], rows: 0, rowH: 20, fs: 11 }
    const legendH = legend && legendLayout.rows ? legendLayout.rows * legendLayout.rowH + 10 : 0
    const rotate = dots
      ? c.markers.length > 4
      : !scatter &&
        style !== 'rank' &&
        v.groups.some((g) => g.name.length > Math.max(7, (W - 100) / Math.max(1, v.groups.length) / 7))
    const xlab = scatter
      ? disp(v.x)
      : dots
        ? ''
        : style === 'rank'
          ? 'Regulon rank'
          : paper
            ? ''
            : disp(c.group)
    const ylab = scatter
      ? disp(v.y)
      : paper
        ? p.unit
        : dots
          ? disp(c.group)
          : isBar
            ? {
                n: 'Number of rows',
                percent: 'Share of rows (%)',
                mean: 'Mean · ' + disp(c.measure),
                median: 'Median · ' + disp(c.measure),
              }[c.stat]
            : disp(c.measure)
    const yMaxChars = compact ? 13 : 17
    const longDotsY = dots && v.groups.some((z) => z.name.length >= 5)
    const yTickFs = longDotsY ? Math.min(fs, compact ? 10.5 : 12.5) : fs
    const maxYTickPx =
      dots && c.axis
        ? v.groups.reduce((m, z) => Math.max(m, textWidth(ellipsize(z.name, yMaxChars), yTickFs)), 0)
        : 0
    const rotFs = Math.min(fs, 11)
    const sin42 = Math.sin((42 * Math.PI) / 180),
      cos42 = Math.cos((42 * Math.PI) / 180)
    const xTicks =
      c.axis && rotate
        ? (dots ? c.markers : v.groups.map((z) => z.name)).map((k) => ellipsize(k, 19))
        : []
    const maxXTickPx = xTicks.reduce((m, t) => Math.max(m, textWidth(t, rotFs)), 0)
    const rotDrop =
      c.axis && rotate
        ? Math.ceil((maxXTickPx + 0.5 * rotFs) * sin42 + (12 + 0.65 * rotFs) * cos42 + 4)
        : 0
    const baseLeft = compact ? 53 : 72
    const right = compact ? 15 : 28
    let left = c.axis
      ? dots
        ? Math.max(baseLeft, Math.ceil(maxYTickPx + (compact ? 38 : 48)))
        : baseLeft
      : 15
    if (c.axis && rotate && xTicks.length) {
      const n = xTicks.length
      const pad = dots ? 0.6 : 0.625
      const denom = n + (dots ? 0.2 : 0.25)
      for (let i = 0; i < n; i++) {
        const alpha = (pad + i) / denom
        if (alpha >= 0.8) break
        const reach =
          (textWidth(xTicks[i], rotFs) + 0.5 * rotFs) * cos42 - (12 - 0.4 * rotFs) * sin42
        const need = Math.ceil((reach + 6 - alpha * (W - right)) / (1 - alpha))
        if (need > left) left = need
      }
    }
    if (c.axis)
      left = Math.min(left, Math.max(baseLeft, Math.min(Math.floor(W * 0.5), W - right - 120)))
    const top =
      (titleLayout.lines.length ? 30 + titleLayout.lines.length * 18 : 18) +
      (continuous || dots ? 32 : 0)
    const xlabOffset = rotate ? rotDrop + 8 + Math.round((fs + 1) * 0.85) : 49
    const axisBottom = c.axis
      ? rotate
        ? xlab
          ? xlabOffset + 12
          : rotDrop + 10
        : xlab
          ? 61
          : 43
      : 14
    const bottom = axisBottom + legendH
    const minPlotH = compact ? 140 : 180
    const totalH = Math.max(H, top + minPlotH + bottom)
    const w = W - left - right,
      h = Math.max(80, totalH - top - bottom)
    svg.current.style.height = totalH > H * 1.35 ? totalH + 'px' : '100%'
    s.attr('viewBox', [0, 0, W, totalH]).attr('font-family', font).attr('fill', ink)
    s.append('rect').attr('width', W).attr('height', totalH).attr('fill', 'white')
    if (titleLayout.lines.length) {
      const tGroup = s.append('g')
      tGroup.append('title').text(title)
      titleLayout.lines.forEach((line, idx) =>
        label(tGroup, W / 2, 24 + idx * 18, line, titleLayout.size, 'middle', ink, 650),
      )
    }
    const g = s.append('g').attr('transform', 'translate(' + left + ',' + top + ')')
    s.append('defs')
      .append('clipPath')
      .attr('id', 'chartBounds')
      .append('rect')
      .attr('width', w)
      .attr('height', h)
    const grid = g.append('g'),
      body = g.append('g').attr('clip-path', 'url(#chartBounds)'),
      data = body.append('g')
    const gx = g.append('g').attr('transform', 'translate(0,' + h + ')'),
      gy = g.append('g')
    function axes(x, y) {
      if (!c.axis) return
      const step = Math.max(1, Math.ceil(x.domain().length / (w / (rotate ? 19 : 43))))
      let ax = d3
        .axisBottom(x)
        .ticks(compact ? 4 : 6)
        .tickSize(5)
        .tickPadding(7)
        .tickSizeOuter(0)
      if (x.bandwidth)
        ax.tickValues(x.domain().filter((_, i) => i % step === 0)).tickFormat((k) =>
          // Upright labels are only used when every name fits its band.
          rotate ? ellipsize(k, 19) : k,
        )
      gx.call(ax)
      if (x.bandwidth)
        gx.selectAll('.tick text').each(function (d) {
          d3.select(this).append('title').text(String(d))
        })
      gy.call(
        d3
          .axisLeft(y)
          .ticks(6)
          .tickFormat(
            y.ticks
              ? (d) =>
                  y.base && Math.abs(Math.log10(d) - Math.round(Math.log10(d))) > 1e-6
                    ? ''
                    : Math.abs(d) >= 1e5 || (Math.abs(d) > 0 && Math.abs(d) < 0.001)
                      ? d.toExponential(1)
                      : d3.format(',.4~f')(d)
              : (d) => ellipsize(d, yMaxChars),
          )
          .tickSize(5)
          .tickPadding(7)
          .tickSizeOuter(0),
      )
      if (!y.ticks)
        gy.selectAll('.tick text').each(function (d) {
          d3.select(this).append('title').text(String(d))
        })
      for (const a of [gx, gy])
        a.attr('font-size', fs)
          .attr('color', ink)
          .attr('font-family', font)
          .selectAll('path,line')
          .attr('stroke-width', 1.1)
      if (!y.ticks) gy.selectAll('text').attr('font-size', yTickFs)
      if (style === 'rank') gx.selectAll('text').attr('font-size', fs)
      if (rotate)
        gx.selectAll('text')
          .attr('transform', 'rotate(-42)')
          .attr('text-anchor', 'end')
          .attr('dx', '-.5em')
          .attr('dy', '.4em')
          .attr('font-size', rotFs)
      if (c.grid && y.ticks)
        grid
          .selectAll('line')
          .data(y.ticks(6))
          .join('line')
          .attr('y1', y)
          .attr('y2', y)
          .attr('x2', w)
          .attr('stroke', '#e9edf0')
    }
    if (c.axis) {
      if (xlab) label(g, w / 2, h + xlabOffset, xlab, fs + 1)
      label(g, 0, 0, ylab, fs + 1).attr(
        'transform',
        'translate(' + (compact ? 13 - left : 20 - left) + ',' + h / 2 + ') rotate(-90)',
      )
    }
    if (legend && legendLayout.items.length) {
      const legendTop = top + h + axisBottom + 14
      const lg = s.append('g').attr('class', 'chart-legend')
      for (const item of legendLayout.items) {
        const y = legendTop + item.row * legendLayout.rowH
        const entry = lg.append('g')
        if (item.text !== item.name) entry.append('title').text(item.name)
        point(entry, item.x + 4, y - 4, 4.5, color(item.name))
        label(entry, item.x + 15, y, item.text, legendLayout.fs, 'start')
      }
    }
    function gradient(key, max, min = 0) {
      const scale = d3.scaleSequential([min, max === min ? min + 1 : max], gradients[c.gradient])
      const x0 = compact ? W - 115 : W - 170,
        bar = compact ? 60 : 100,
        t = top - 22,
        lx = compact ? 8 : Math.min(left, Math.max(16, x0 - 260)),
        labelSize = compact ? 10 : 12
      for (let i = 0; i < bar; i++)
        s.append('rect')
          .attr('x', x0 + i)
          .attr('y', t - 9)
          .attr('width', 1.2)
          .attr('height', 10)
          .attr('fill', scale(min + ((max - min) * i) / bar))
      const maxChars = Math.max(8, Math.floor((x0 - lx - 38) / (labelSize * 0.6)))
      const shortKey = ellipsize(key, maxChars)
      const cap = label(s, lx, t, shortKey, labelSize, 'start', ink, 550)
      if (shortKey !== key) cap.append('title').text(key)
      label(s, x0 - 7, t, tidy(min), 11, 'end')
      label(s, x0 + bar + 6, t, tidy(max), 11, 'start')
      return scale
    }
    controls.current = null
    if (!v.rows.length || (dots && !c.markers.length)) {
      const emptyMsg =
        dots && !c.markers.length
          ? 'Select at least one marker to show this plot'
          : v.scope?.excludedTotal > 0
            ? 'No observations match the current filters or selection'
            : 'Select data to show this plot'
      label(s, W / 2, totalH / 2, emptyMsg, compact ? 12 : 14)
      return
    }
    if (scatter) {
      const x = d3.scaleLinear(extent(v.rows.map((d) => d[v.x])), [0, w])
      const y = d3.scaleLinear(
        extent(qc ? [0, c.mt, ...v.rows.map((d) => d[v.y])] : v.rows.map((d) => d[v.y])),
        [h, 0],
      )
      axes(x, y)
      const feature = c.color === 'gene' ? c.gene : c.color
      const [mn, mx] = d3.extent(v.rows, (d) => d[feature])
      const scale = continuous
        ? gradient(disp(feature) + (mx === 0 ? ' · all zero' : ''), mx ?? 0, Math.min(mn || 0, 0))
        : null
      const series = continuous
        ? [...v.rows].sort((a, b) => (a[feature] ?? -Infinity) - (b[feature] ?? -Infinity))
        : v.rows
      const r = c.size * (compact ? 1.15 : Math.min(2.4, Math.max(1.6, w / 315)))
      data
        .attr('fill-opacity', c.opacity)
        .selectAll('circle')
        .data(series)
        .join('circle')
        .attr('cx', (d) => x(d[v.x]))
        .attr('cy', (d) => y(d[v.y]))
        .attr('r', r)
        .attr('fill', (d) =>
          continuous ? (d[feature] == null ? '#dadada' : scale(d[feature])) : color(v.getGroup(d)),
        )
      if (qc && c.threshold)
        pathLine(data, -w * 8, y(c.mt), w * 9, y(c.mt), '#f00', 2)
          .attr('stroke-dasharray', '9 6')
          .attr('vector-effect', 'non-scaling-stroke')
      if (c.labels && !qc && c.group !== '@') {
        for (const z of v.groups) {
          const a = d3.median(z.rows, (d) => x(d[v.x])),
            b = d3.median(z.rows, (d) => y(d[v.y]))
          const shortName = ellipsize(z.name, 22)
          label(
            data,
            a,
            b + 4,
            shortName,
            compact ? 11 : Math.max(10, Math.min(W > 780 ? 19 : 16, 200 / Math.max(1, shortName.length))),
            'middle',
            '#101623',
            650,
          )
            .attr('stroke', '#ffffffcc')
            .attr('stroke-width', 2.5)
            .attr('paint-order', 'stroke')
        }
      }
      const tree = d3.quadtree(
        v.rows,
        (d) => x(d[v.x]),
        (d) => y(d[v.y]),
      )
      let tf = d3.zoomIdentity
      const z = d3
        .zoom()
        .extent([
          [left, top],
          [left + w, top + h],
        ])
        .scaleExtent([0.45, 12])
        .filter((e) => e.type !== 'wheel' || e.ctrlKey || e.metaKey)
        .on('zoom', (e) => {
          tf = d3.zoomIdentity
            .translate(
              e.transform.x + left * (e.transform.k - 1),
              e.transform.y + top * (e.transform.k - 1),
            )
            .scale(e.transform.k)
          data.attr('transform', tf)
          axes(tf.rescaleX(x), tf.rescaleY(y))
          tt.current.hidden = true
        })
      s.call(z)
      controls.current = (f) =>
        s.call(f === 0 ? z.transform : z.scaleBy, f === 0 ? d3.zoomIdentity : f)
      s.on('pointermove.tip', (e) => {
        const [a, b] = d3.pointer(e, g.node()),
          node = tt.current
        const d =
          a >= 0 && b >= 0 && a <= w && b <= h && tree.find(tf.invertX(a), tf.invertY(b), 8 / tf.k)
        if (!d || e.buttons) {
          node.hidden = true
          return
        }
        const idKey = v.idField || 'barcode'
        const idVal = d[idKey] != null ? String(d[idKey]) : ''
        node.hidden = false
        node.textContent = [
          idVal,
          c.group !== '@' && !qc ? disp(c.group) + ' ' + v.getGroup(d) : qc ? v.getGroup(d) : '',
          disp(v.x) + '  ' + tidy(d[v.x]),
          disp(v.y) + '  ' + tidy(d[v.y]),
          continuous ? disp(feature) + '  ' + tidy(d[feature]) : '',
        ]
          .filter(Boolean)
          .join('\n')
        const rect = holder.current.getBoundingClientRect()
        node.style.left =
          Math.max(
            4,
            Math.min(width - node.offsetWidth - 5, e.clientX - rect.left + 14),
          ) + 'px'
        node.style.top =
          Math.max(
            4,
            Math.min(
              holder.current.scrollHeight - node.offsetHeight - 5,
              e.clientY - rect.top + holder.current.scrollTop + 10,
            ),
          ) + 'px'
      }).on('pointerleave.tip', () => (tt.current.hidden = true))
      return () => {
        s.on('.zoom', null).on('.tip', null)
        if (tt.current) tt.current.hidden = true
      }
    }
    if (dots) {
      const x = d3.scalePoint(c.markers, [0, w]).padding(0.6),
        y = d3
          .scalePoint(
            v.groups.map((g) => g.name),
            [h, 0],
          )
          .padding(0.7)
      axes(x, y)
      const a = v.groups.flatMap((g) =>
        c.markers.map((k) => ({
          k,
          g: g.name,
          m: d3.mean(g.rows, (r) => r[k]),
          pct: d3.mean(g.rows, (r) => (Number.isFinite(r[k]) ? +(r[k] > 0) : undefined)),
        })),
      )
      const scale = gradient(
        compact ? 'Mean · size = % > 0' : 'Mean expression · area = % positive',
        d3.max(a, (d) => d.m) ?? 0,
        Math.min(0, d3.min(a, (d) => d.m) ?? 0),
      )
      for (const d of a)
        if (d.pct > 0)
          point(
            data,
            x(d.k),
            y(d.g),
            Math.min(x.step(), y.step(), 48) * 0.44 * Math.sqrt(d.pct),
            scale(d.m),
            d.k + ' · ' + d.g + '\nMean ' + tidy(d.m) + '\nDetected ' + num(100 * d.pct) + '%',
          )
      return
    }
    if (style === 'rank') {
      const x = d3.scaleLinear([1, p.groups.length], [4, w - 5]),
        y = d3.scaleLinear(extent(v.groups.flatMap((g) => g.vals)), [h, 0])
      axes(x, y)
      v.groups.forEach((d, i) => {
        if (!d.vals.length) return
        point(data, x(d.i + 1), y(d.vals[0]), 3.3, colors[0], d.name + ' ' + tidy(d.vals[0]))
        if (c.labels && i < 4)
          label(data, x(d.i + 1) + 8, Math.max(y(d.vals[0]) + 4, 14 + i * 16), d.name, 11, 'start')
      })
      return
    }
    const x = d3
        .scaleBand(
          v.groups.map((g) => g.name),
          [0, w],
        )
        .padding(0.25),
      cx = (k) => x(k) + x.bandwidth() / 2
    const values = v.groups.map((g) => {
      const a = summary(g.name, g.vals)
      return {
        ...a,
        name: g.name,
        vals: g.vals,
        v: isBar
          ? {
              n: g.rows.length,
              percent: (100 * g.rows.length) / v.rows.length,
              mean: a.Mean,
              median: a.Median,
            }[c.stat]
          : style === 'stack'
            ? d3.sum(g.vals)
            : a.Mean,
      }
    })
    const ys = values
      .flatMap((a) =>
        style === 'stack' || isBar
          ? [a.v]
          : style === 'bar' && c.showSD
            ? [a.Min, a.Max, a.v + (a.SD || 0), a.v - (a.SD || 0)]
            : [a.Min, a.Max],
      )
      .filter(Number.isFinite)
    if (!ys.length) {
      label(s, W / 2, totalH / 2, 'No numeric values for this selection', compact ? 12 : 14)
      return
    }
    const [low, high] = extent(ys)
    const log = paper && p.logSuggested && c.log && style === 'bar'
    const y = log
      ? d3
          .scaleLog()
          .domain([0.1, Math.max(1, d3.max(ys))])
          .range([h, 0])
          .nice()
      : d3.scaleLinear([d3.min(ys) >= 0 ? 0 : low, Math.max(high, 0)], [h, 0]).nice()
    const bottomY = log ? y.domain()[0] : 0
    axes(x, y)
    if (style === 'line') {
      for (const r of v.series) {
        const xy = v.gr.map(({ name, i }) => [cx(name), r.values[i], name])
        data
          .append('path')
          .attr(
            'd',
            d3
              .line()
              .defined((d) => Number.isFinite(d[1]) && !/^NL /.test(d[2]))
              .x((d) => d[0])
              .y((d) => y(d[1]))(xy),
          )
          .attr('fill', 'none')
          .attr('stroke', color(r.name))
          .attr('stroke-width', 2)
        for (const [a, b, n] of xy)
          if (Number.isFinite(b))
            point(
              data,
              a,
              y(b),
              c.size * 6,
              color(r.name),
              r.name + ' · ' + n + '\n' + tidy(b),
            ).attr('stroke', 'white')
      }
    } else if (style === 'stack') {
      for (const { name, i } of v.gr) {
        let total = 0
        for (const r of v.series) {
          const val = r.values[i]
          if (!Number.isFinite(val)) continue
          data
            .append('rect')
            .attr('x', x(name))
            .attr('y', y(total + val))
            .attr('width', x.bandwidth())
            .attr('height', Math.max(0, y(total) - y(total + val)))
            .attr('fill', color(r.name))
            .append('title')
            .text(r.name + ' · ' + name + '\n' + tidy(val) + '%')
          total += val
        }
      }
    } else
      for (const [i, a] of values.entries()) {
        const pos = cx(a.name),
          col = paper ? colors[i % colors.length] : color(a.name),
          bw = Math.min(x.bandwidth(), 90)
        if (style === 'box') {
          box(data, pos, y, bw * 0.82, a.vals, col, a.name)
          continue
        }
        if (!Number.isFinite(a.v)) continue
        const barVal = log ? Math.max(a.v, bottomY) : a.v
        data
          .append('rect')
          .attr('x', pos - bw / 2)
          .attr('y', y(Math.max(barVal, bottomY)))
          .attr('width', bw)
          .attr('height', Math.abs(y(bottomY) - y(barVal)))
          .attr('fill', col)
          .attr('opacity', paper ? 0.65 : c.opacity)
          .append('title')
          .text(a.name + ' · ' + tidy(a.v))
        if (paper) {
          if (c.showSD && a.SD) {
            pathLine(
              data,
              pos,
              y(log ? Math.max(bottomY, a.v - a.SD) : a.v - a.SD),
              pos,
              y(log ? Math.max(bottomY, a.v + a.SD) : a.v + a.SD),
            )
            for (const e of [1, -1])
              if (!log || a.v + e * a.SD >= bottomY)
                pathLine(data, pos - 7, y(a.v + e * a.SD), pos + 7, y(a.v + e * a.SD))
          }
          if (c.showPoints)
            a.vals.forEach((q, j) =>
              point(
                data,
                pos + (((j * 0.618) % 1) - 0.5) * bw * 0.55,
                y(log ? Math.max(bottomY, q) : q),
                3 * c.size,
                ink,
                a.name + ' · ' + tidy(q),
              ).attr('opacity', 0.7),
            )
        } else if (c.labels && x.bandwidth() >= 20)
          label(
            g,
            pos,
            y(barVal) + (barVal < 0 ? 15 : -7),
            tidy(+a.v.toFixed(2)),
            Math.max(9, Math.min(12, w / values.length / 3.5)),
          )
      }
  }, [v, c, p, width, height])
  return (
    <div ref={holder} className="viewport">
      <svg
        className="plot-svg"
        role="img"
        aria-label={c.title || (c.type === 'paper' ? p.title : c.type + ' visualization')}
        ref={svg}
      />
      <div className="tip" ref={tt} hidden />
    </div>
  )
}
