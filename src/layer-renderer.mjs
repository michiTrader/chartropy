export function layerBounds(layers) {
  let low = Infinity;
  let high = -Infinity;
  const include = value => {
    if (!Number.isFinite(value)) return;
    low = Math.min(low, value);
    high = Math.max(high, value);
  };
  for (const {kind, items, baseline, autoscale} of layers) {
    if (!items.length || autoscale === false) continue;
    if (kind === 'histogram' || kind === 'area') include(baseline);
    for (const item of items) {
      include(item.value);
      include(item.toValue);
      for (const level of item.levels ?? []) {
        include(level.price - item.tickSize / 2);
        include(level.price + item.tickSize / 2);
      }
    }
  }
  return [low, high];
}

export function drawLayer(ctx, layer, {x, y, cell, cursor, colors, top, bottom}) {
  const {items, kind, opacity, baseline} = layer;
  if (!items.length) return;
  const color = layer.color ?? colors.signal;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = ctx.strokeStyle = color;
  if (['line', 'step', 'area'].includes(kind)) {
    let group = [];
    const flush = () => {
      if (!group.length) return;
      ctx.beginPath();
      ctx.moveTo(x(group[0].index), y(group[0].value));
      for (const [index, item] of group.entries()) {
        if (index && kind === 'step') ctx.lineTo(x(item.index), y(group[index - 1].value));
        ctx.lineTo(x(item.index), y(item.value));
      }
      if (kind === 'area') {
        ctx.lineTo(x(group.at(-1).index), y(baseline));
        ctx.lineTo(x(group[0].index), y(baseline));
        ctx.closePath();
        ctx.fill();
      } else ctx.stroke();
      group = [];
    };
    for (const item of items) {
      if (item.index > (group.at(-1)?.index ?? item.index) + 1) flush();
      group.push(item);
    }
    flush();
  } else {
    for (const item of items) {
      ctx.fillStyle = ctx.strokeStyle = item.color ?? color;
      const cx = x(item.index);
      const cy = y(item.value);
      switch (kind) {
        case 'histogram': {
          const base = y(baseline);
          ctx.fillRect(cx - cell * .35, Math.min(cy, base), cell * .7, Math.max(1, Math.abs(cy - base)));
          break;
        }
        case 'segment': {
          const end = Math.min(item.endIndex, cursor);
          const fraction = item.endIndex === item.index ? 1 : (end - item.index) / (item.endIndex - item.index);
          ctx.beginPath(); ctx.moveTo(cx, cy);
          ctx.lineTo(x(end), y(item.value + (item.toValue - item.value) * fraction)); ctx.stroke();
          break;
        }
        case 'rect':
        case 'heatmap': {
          const end = x(Math.min(item.endIndex, cursor));
          const other = y(item.toValue);
          ctx.fillRect(cx - cell / 2, Math.min(cy, other), end - cx + cell, Math.max(1, Math.abs(cy - other)));
          break;
        }
        case 'label':
          ctx.font = '12px system-ui'; ctx.textAlign = 'left';
          ctx.fillText(item.text, cx + 3, item.verticalAnchor === 'bottom' ? bottom - 8 : cy);
          break;
        case 'scatter':
        case 'arrow':
          ctx.beginPath();
          if (kind === 'scatter') ctx.arc(cx, cy, 3, 0, 2 * Math.PI);
          else { ctx.moveTo(cx, cy - 5); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx + 4, cy + 4); }
          ctx.fill();
          break;
        case 'footprint': {
          if (cell < 12) break;
          ctx.font = '11px system-ui'; ctx.textAlign = 'center';
          for (const {price, bid, ask} of item.levels) {
            const center = y(price);
            if (center < top || center > bottom) continue;
            const height = Math.max(1, Math.abs(y(price + item.tickSize / 2) - y(price - item.tickSize / 2)));
            ctx.fillStyle = colors.down; ctx.fillRect(cx - cell * .46, center - height / 2, cell * .44, height);
            ctx.fillStyle = colors.up; ctx.fillRect(cx + cell * .02, center - height / 2, cell * .44, height);
            if (cell >= 56 && height >= 13) {
              ctx.fillStyle = colors.paper;
              ctx.fillText(bid.toLocaleString('es-CO'), cx - cell * .24, center, cell * .41);
              ctx.fillText(ask.toLocaleString('es-CO'), cx + cell * .24, center, cell * .41);
            }
          }
          for (const [key, tint] of [['poc', colors.signal], ['vah', colors.muted], ['val', colors.muted]]) {
            if (!Number.isFinite(item[key])) continue;
            ctx.strokeStyle = tint;
            ctx.beginPath(); ctx.moveTo(cx - cell * .48, y(item[key]));
            ctx.lineTo(cx + cell * .48, y(item[key])); ctx.stroke();
          }
          break;
        }
      }
    }
  }
  ctx.restore();
}
