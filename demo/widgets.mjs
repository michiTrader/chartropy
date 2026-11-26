import {widgetAt} from '../src/layers.mjs';

function floatingWindow(layer, content, bounds) {
  const frame = document.createElement('div');
  const handle = document.createElement('header');
  frame.className = 'chart-window';
  handle.textContent = layer.name;
  frame.append(handle, content);
  let origin;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    origin = {x: event.clientX - frame.offsetLeft, y: event.clientY - frame.offsetTop};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (!origin) return;
    frame.style.left = `${Math.max(0, Math.min(event.clientX - origin.x, bounds.clientWidth - frame.offsetWidth))}px`;
    frame.style.top = `${Math.max(0, Math.min(event.clientY - origin.y, bounds.clientHeight - frame.offsetHeight))}px`;
    frame.style.right = 'auto';
    frame.style.bottom = 'auto';
  });
  handle.addEventListener('lostpointercapture', () => { origin = undefined; });
  return frame;
}

export function chartWidgets(containers, recording, onAction) {
  const controls = [];
  Object.values(containers).forEach(container => container.replaceChildren());
  for (const layer of recording.layers) {
    if (!['table', 'button'].includes(layer.kind)) continue;
    const element = document.createElement(layer.kind === 'table' ? 'section' : 'button');
    element.className = 'chart-widget';
    const container = containers[layer.placement];
    const frame = layer.placement === 'floating' ? floatingWindow(layer, element, container) : element;
    container.append(frame);
    let previous;
    if (layer.kind === 'button') {
      element.type = 'button';
      element.addEventListener('click', () => { if (previous) onAction(previous.action); });
    }
    controls.push(cursor => {
      const current = widgetAt(layer, cursor);
      frame.hidden = !current;
      if (current === previous) return;
      previous = current;
      if (!current) return;
      if (layer.kind === 'button') element.textContent = current.text;
      else {
        const table = document.createElement('table');
        table.createCaption().textContent = layer.name;
        for (const cells of current.rows) {
          const row = table.insertRow();
          const title = document.createElement('th');
          title.scope = 'row'; title.textContent = cells[0] ?? '';
          row.append(title);
          for (const cell of cells.slice(1)) row.insertCell().textContent = cell;
        }
        element.replaceChildren(table);
      }
    });
  }
  return cursor => controls.forEach(control => control(cursor));
}
