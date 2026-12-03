/* MOV snapshots are taken in paint order. The encoder reuses these bitmaps for
   the entire timeline, including both initially hidden and visible stack faces. */
export async function createMotionSurface(root, { width, height, scale, background, fontEmbedCSS, stacks, motionState, updateRoutes }) {
  const output = document.createElement('canvas');
  output.width = width * scale;
  output.height = height * scale;
  const context = output.getContext('2d');
  const origin = root.getBoundingClientRect();
  const owned = [output];
  const drawSteps = [];
  const capture = (element, options) => window.htmlToImage.toCanvas(element, {
    pixelRatio: scale, skipAutoScale: true, fontEmbedCSS, ...options,
  });
  const dispose = () => {
    for (const canvas of owned) { canvas.width = 0; canvas.height = 0; }
    owned.length = 0;
    drawSteps.length = 0;
  };
  const isOverlay = node => node.classList?.contains('route-highlight-overlay');
  const stackById = new Map(stacks.map(stack => [stack.id, stack]));
  let first = true;
  let batch = [];

  // Capture static siblings together, with their original grid, shadows and
  // clipping. Keep only their occupied rectangle above the background layer.
  async function flush() {
    if (!first && !batch.length) return;
    const included = new Set(batch);
    const bitmap = await capture(root, {
      width, height, backgroundColor: first ? background : undefined,
      style: first ? {} : { background: 'transparent', boxShadow: 'none' },
      filter: node => (node.parentElement !== root || included.has(node))
        && !(node.hasAttribute?.('data-stack-motion-layer') && stackById.has(node.closest('[data-widget-id]')?.dataset.widgetId))
        && !(stacks.length && isOverlay(node)),
    });
    if (first) {
      owned.push(bitmap);
      drawSteps.push(() => context.drawImage(bitmap, 0, 0, width, height));
    } else {
      try {
        const boxes = batch.map(node => node.getBoundingClientRect());
        const left = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.left)) - origin.left - 96));
        const top = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.top)) - origin.top - 96));
        const right = Math.min(width, Math.ceil(Math.max(...boxes.map(b => b.right)) - origin.left + 96));
        const bottom = Math.min(height, Math.ceil(Math.max(...boxes.map(b => b.bottom)) - origin.top + 96));
        if (right > left && bottom > top) {
          const tile = document.createElement('canvas');
          owned.push(tile);
          tile.width = (right - left) * scale;
          tile.height = (bottom - top) * scale;
          tile.getContext('2d').drawImage(bitmap, -left * scale, -top * scale);
          drawSteps.push(() => context.drawImage(tile, left, top, right - left, bottom - top));
        }
      } finally { bitmap.width = 0; bitmap.height = 0; }
    }
    first = false;
    batch = [];
  }

  function routePainter(element, reference) {
    const overlays = Array.from(element.querySelectorAll('.route-highlight-overlay'), svg => {
      const rect = svg.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(svg.parentElement).borderTopLeftRadius) || 0;
      return { rect, radius, view: svg.viewBox.baseVal, groups: [...svg.querySelectorAll('[data-route-highlight]')] };
    });
    return ctx => {
      for (const { rect, radius, view, groups } of overlays) {
        ctx.save();
        ctx.translate(rect.left - reference.left, rect.top - reference.top);
        ctx.beginPath();
        ctx.roundRect(0, 0, rect.width, rect.height, radius);
        ctx.clip();
        ctx.scale(rect.width / view.width, rect.height / view.height);
        for (const group of groups) {
          const alpha = Number(group.style.opacity);
          if (!alpha) continue;
          ctx.strokeStyle = ctx.fillStyle = 'rgba(255,255,255,.88)';
          ctx.lineCap = 'round';
          ctx.filter = 'blur(' + (1.7 * scale) + 'px)';
          for (const segment of group.querySelectorAll('[data-route-highlight-segment]')) {
            ctx.globalAlpha = alpha * Number(segment.style.opacity);
            ctx.lineWidth = parseFloat(segment.style.strokeWidth);
            ctx.stroke(new Path2D(segment.getAttribute('d') || ''));
          }
          const head = group.querySelector('.route-highlight-head');
          ctx.globalAlpha = alpha;
          ctx.filter = 'blur(' + (2.9 * scale) + 'px) drop-shadow(0 0 ' + (14 * scale) + 'px white)';
          ctx.beginPath();
          ctx.arc(Number(head.getAttribute('cx')), Number(head.getAttribute('cy')), 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };
  }

  async function captureStack(node, stack) {
    const shell = node.querySelector('.stack-shell');
    const shellRect = shell.getBoundingClientRect();
    const shellStyle = getComputedStyle(shell);
    const border = parseFloat(shellStyle.borderTopWidth) || 0;
    const rim = border + 1; // Keep the inner highlight and antialiased edge stationary.
    const radius = parseFloat(shellStyle.borderTopLeftRadius) || 0;
    const front = node.querySelector('[data-stack-motion-layer="front"]');
    const surfaceColor = getComputedStyle(front).backgroundColor;
    const layers = [...node.querySelectorAll('[data-stack-motion-layer]')];
    const sharedSurface = layers.every(face => getComputedStyle(face).backgroundColor === surfaceColor);
    // Paint the normal card surface and inset shadow into the stationary shell.
    const shellCss = shell.style.cssText;
    try {
      if (sharedSurface) shell.style.backgroundColor = surfaceColor;
      else shell.style.boxShadow = [shellStyle.boxShadow === 'none' ? '' : shellStyle.boxShadow,
        `inset 0 0 0 1px ${surfaceColor}`].filter(Boolean).join(', ');
      await flush();
    } finally { shell.style.cssText = shellCss; }
    const faces = [];
    for (const face of layers) {
      const original = face.style.cssText;
      try {
        Object.assign(face.style, { transform: 'none', visibility: 'visible', opacity: '1' });
        const rect = face.getBoundingClientRect();
        const bitmap = await capture(face, {
          width: rect.width, height: rect.height, filter: node => !isOverlay(node),
          style: {
            position: 'relative', inset: 'auto', margin: '0', borderRadius: '0',
            ...(sharedSurface ? { backgroundColor: 'transparent' } : {}),
          },
        });
        owned.push(bitmap);
        let source = bitmap;
        let refresh = null;
        if (face.querySelector('.route-highlight-overlay')) {
          const paint = routePainter(face, rect);
          source = document.createElement('canvas');
          owned.push(source);
          source.width = bitmap.width;
          source.height = bitmap.height;
          const ctx = source.getContext('2d');
          ctx.scale(scale, scale);
          refresh = () => {
            ctx.clearRect(0, 0, rect.width, rect.height);
            ctx.drawImage(bitmap, 0, 0, rect.width, rect.height);
            paint(ctx);
          };
        }
        faces.push({ role: face.dataset.stackMotionLayer, rect, source, refresh });
      } finally { face.style.cssText = original; }
    }
    drawSteps.push(time => {
      const state = motionState(stack, time);
      context.save();
      context.beginPath();
      context.roundRect(shellRect.left - origin.left + rim, shellRect.top - origin.top + rim,
        Math.max(0, shellRect.width - 2 * rim), Math.max(0, shellRect.height - 2 * rim), Math.max(0, radius - rim));
      context.clip();
      for (const face of faces.sort((a, b) => state[a.role].zIndex - state[b.role].zIndex)) {
        const pose = state[face.role];
        if (!pose.visible || !pose.opacity) continue;
        const { rect } = face;
        face.refresh?.();
        context.save();
        context.translate(rect.left - origin.left, rect.top - origin.top);
        context.translate(pose.x + rect.width / 2, pose.y + rect.height / 2);
        context.scale(pose.scale, pose.scale);
        context.globalAlpha = pose.opacity;
        context.drawImage(face.source, -rect.width / 2, -rect.height / 2, rect.width, rect.height);
        context.restore();
      }
      context.restore();
    });
  }

  try {
    const children = [...root.children].sort((a, b) =>
      (Number.parseInt(getComputedStyle(a).zIndex) || 0) - (Number.parseInt(getComputedStyle(b).zIndex) || 0));
    for (const node of children) {
      batch.push(node);
      const stack = stackById.get(node.dataset.widgetId);
      if (stack) {
        await captureStack(node, stack);
      } else if (stacks.length && node.querySelector('.route-highlight-overlay')) {
        await flush();
        const paint = routePainter(node, origin);
        drawSteps.push(() => paint(context));
      }
    }
    await flush();
    context.scale(scale, scale);
    return {
      render(time) {
        if (stacks.length) updateRoutes(time);
        context.clearRect(0, 0, width, height);
        for (const draw of drawSteps) draw(time);
        return output;
      },
      dispose,
    };
  } catch (error) { dispose(); throw error; }
}
