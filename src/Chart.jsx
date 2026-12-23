import React, { useLayoutEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { palettes, gradients, disp, num, tidy, saveFile, summary } from './data'

const font = 'Inter Variable, Arial, sans-serif',
  ink = '#161d27'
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
  img.src = url
}
export function Chart({ view: v, c, p, controls }) {
  const holder = useRef(null),
    svg = useRef(null),
    tt = useRef(null)
  const [dim, setDim] = useState([0, 0])
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) =>
      setDim([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]),
    )
    ro.observe(holder.current)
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
      compact = W < 520
    s.attr('viewBox', [0, 0, W, H]).attr('font-family', font).attr('fill', ink)
    s.append('rect').attr('width', W).attr('height', H).attr('fill', 'white')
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
    const legend =
      !continuous &&
      c.legend &&
      !dots &&
      style !== 'rank' &&
      !(paper && (style === 'bar' || style === 'box'))
    const legendNames = paper ? v.series.map((s) => s.name) : v.groups.map((g) => g.name)
    const legendWidth = Math.max(46, ...legendNames.map((n) => n.length * (compact ? 5.9 : 7) + 28))
    const columns = Math.max(1, Math.floor((W - 20) / legendWidth)),
      legendRows = legend ? Math.ceil(legendNames.length / columns) : 0
    const rotate = dots
      ? c.markers.length > 4
      : !scatter &&
        style !== 'rank' &&
        v.groups.some((g) => g.name.length > Math.max(7, (W - 100) / v.groups.length / 7))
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
    const left = c.axis
        ? dots && v.groups.some((z) => z.name.length >= 5)
          ? compact
            ? 103
            : 138
          : compact
            ? 53
            : 72
        : 15,
      top = (title ? 48 : 18) + (continuous || dots ? 32 : 0),
      right = compact ? 15 : 28
    const bottom = (c.axis ? (rotate ? 106 : xlab ? 61 : 43) : 14) + Math.min(legendRows, 7) * 20
    const w = W - left - right,
      h = Math.max(80, H - top - bottom)
    if (title)
      label(
        s,
        W / 2,
        27,
        title,
        Math.min(18, Math.max(10, (W - 22) / (0.58 * title.length))),
        'middle',
        ink,
        650,
      )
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
    const fs = compact ? 10.5 : Math.min(17, Math.max(13, W / 49))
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
          k.length > 19 ? k.slice(0, 18) + '…' : k,
        )
      gx.call(ax)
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
              : (d) => String(d).slice(0, 13),
          )
          .tickSize(5)
          .tickPadding(7)
          .tickSizeOuter(0),
      )
      for (const a of [gx, gy])
        a.attr('font-size', fs)
          .attr('color', ink)
          .attr('font-family', font)
          .selectAll('path,line')
          .attr('stroke-width', 1.1)
      if (style === 'rank') gx.selectAll('text').attr('font-size', fs)
      if (rotate)
        gx.selectAll('text')
          .attr('transform', 'rotate(-42)')
          .attr('text-anchor', 'end')
          .attr('dx', '-.5em')
          .attr('dy', '.4em')
          .attr('font-size', Math.min(fs, 11))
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
      label(g, w / 2, h + (rotate ? 99 : 49), xlab, fs + 1)
      label(g, 0, 0, ylab, fs + 1).attr(
        'transform',
        'translate(' + (compact ? 13 - left : 20 - left) + ',' + h / 2 + ') rotate(-90)',
      )
    }
    if (legend) {
      legendNames.slice(0, 7 * columns).forEach((n, i) => {
        const x = 15 + (i % columns) * legendWidth,
          y = H - (Math.min(legendRows, 7) - 1 - Math.floor(i / columns)) * 20 - 13
        point(s, x + 4, y - 4, 4.5, color(n))
        label(s, x + 15, y, n, compact ? 10 : 11.5, 'start')
      })
    }
    function gradient(key, max, min = 0) {
      const scale = d3.scaleSequential([min, max === min ? min + 1 : max], gradients[c.gradient])
      const x0 = compact ? W - 115 : W - 170,
        bar = compact ? 60 : 100,
        t = top - 22
      for (let i = 0; i < bar; i++)
        s.append('rect')
          .attr('x', x0 + i)
          .attr('y', t - 9)
          .attr('width', 1.2)
          .attr('height', 10)
          .attr('fill', scale(min + ((max - min) * i) / bar))
      label(s, compact ? 8 : left, t, key, compact ? 10 : 12, 'start', ink, 550)
      label(s, x0 - 7, t, tidy(min), 11, 'end')
      label(s, x0 + bar + 6, t, tidy(max), 11, 'start')
      return scale
    }
    controls.current = null
    if (!v.rows.length || (dots && !c.markers.length)) {
      label(s, W / 2, H / 2, 'Select data to show this plot', 14)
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
          label(
            data,
            a,
            b + 4,
            z.name,
            compact ? 11 : Math.min(W > 780 ? 19 : 16, 200 / z.name.length),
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
        node.hidden = false
        node.textContent = [
          d.barcode,
          c.group !== '@' && !qc ? disp(c.group) + ' ' + v.getGroup(d) : qc ? v.getGroup(d) : '',
          disp(v.x) + '  ' + tidy(d[v.x]),
          disp(v.y) + '  ' + tidy(d[v.y]),
          continuous ? disp(feature) + '  ' + tidy(d[feature]) : '',
        ]
          .filter(Boolean)
          .join('\n')
        node.style.left =
          Math.max(
            4,
            Math.min(
              width - node.offsetWidth - 5,
              e.clientX - holder.current.getBoundingClientRect().left + 14,
            ),
          ) + 'px'
        node.style.top =
          Math.max(
            4,
            Math.min(
              height - node.offsetHeight - 5,
              e.clientY - holder.current.getBoundingClientRect().top + 10,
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
      label(s, W / 2, H / 2, 'No numeric values for this selection', 14)
      return
    }
    const [low, high] = extent(ys)
    const log = paper && p.logSuggested && c.log && style === 'bar'
    const y = log
      ? d3
          .scaleLog()
          .domain([0.1, d3.max(ys)])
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
        data
          .append('rect')
          .attr('x', pos - bw / 2)
          .attr('y', y(Math.max(a.v, bottomY)))
          .attr('width', bw)
          .attr('height', Math.abs(y(bottomY) - y(a.v)))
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
              y(a.v + a.SD),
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
                y(q),
                3 * c.size,
                ink,
                a.name + ' · ' + tidy(q),
              ).attr('opacity', 0.7),
            )
        } else if (c.labels)
          label(
            g,
            pos,
            y(a.v) + (a.v < 0 ? 15 : -7),
            tidy(+a.v.toFixed(2)),
            Math.min(12, w / values.length / 3.5),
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
