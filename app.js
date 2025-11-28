// シンプルな図形お絵かきアプリのスクリプト
// 機能: 下部パレットにランダム図形、ドラッグして上のキャンバスに配置、配置した図形は移動可能、Undoは3回、JPEGダウンロード

(() => {
  const palette = document.getElementById('palette');
  const canvasEl = document.getElementById('canvas');
  const undoBtn = document.getElementById('undoBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const regenBtn = document.getElementById('regenBtn');
  const undoCountEl = document.getElementById('undoCount');

  let state = {
    placed: [], // {id,type,color,w,h,x,y}
    undoRemaining: 3,
    selectedId: null,
    suppressNextDeselect: false,
  };

  let idCounter = 1;

  const SHAPE_TYPES = ['circle','square','triangle','hexagon'];

  function randomInt(min,max){ return Math.floor(Math.random()*(max-min+1))+min; }
  function randomColor(){ const h = randomInt(0,360); const s = randomInt(60,95); const l = randomInt(40,60); return `hsl(${h} ${s}% ${l}%)`; }

  // generate palette
  function genPalette(count=9){
    palette.innerHTML = '';
    for(let i=0;i<count;i++){
      const type = SHAPE_TYPES[randomInt(0,SHAPE_TYPES.length-1)];
      const size = randomInt(40,80);
      const color = randomColor();
      const sw = document.createElement('div');
      sw.className = 'shape-swatch';
      sw.dataset.type = type;
      sw.dataset.size = size;
      sw.dataset.color = color;
      sw.style.width = `${90}px`;
      sw.style.height = `${90}px`;

      // render minimal preview
      const preview = document.createElement('div');
      preview.style.width = `${size}px`;
      preview.style.height = `${size}px`;
      preview.style.background = color;
      preview.style.display = 'flex';
      preview.style.alignItems = 'center';
      preview.style.justifyContent = 'center';

      if(type === 'circle'){
        preview.classList.add('shape-circle');
        preview.style.borderRadius = '50%';
      } else if(type === 'square'){
        // nothing extra
      } else if(type === 'triangle'){
        // create triangle using svg to make color adjustable
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('width', size);
        svg.setAttribute('height', size);
        const pts = `${size/2},0 ${size},${size} 0,${size}`;
        const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('fill', color);
        svg.appendChild(poly);
        preview.style.background = 'transparent';
        preview.appendChild(svg);
      } else if(type === 'hexagon'){
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('width', size);
        svg.setAttribute('height', size);
        const r = size/2;
        const cx = r, cy = r;
        let pts = [];
        for(let k=0;k<6;k++) pts.push([cx + r*Math.cos(Math.PI/3*k - Math.PI/6), cy + r*Math.sin(Math.PI/3*k - Math.PI/6)].join(','));
        const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
        poly.setAttribute('points', pts.join(' '));
        poly.setAttribute('fill', color);
        svg.appendChild(poly);
        preview.style.background = 'transparent';
        preview.appendChild(svg);
      }

      sw.appendChild(preview);
      palette.appendChild(sw);

      // pointer drag start from swatches
      sw.addEventListener('pointerdown', (e)=>{
        if (!e.isPrimary) return;
        const shapeSpec = {type,size,color};
        if (e.pointerType === 'mouse'){
          if (e.button !== 0) return;
          e.preventDefault();
          startDragFromSwatch(e, shapeSpec);
          return;
        }
        if (e.pointerType === 'touch' || e.pointerType === 'pen'){
          initiateDirectionalDrag(e, shapeSpec);
          return;
        }
        e.preventDefault();
        startDragFromSwatch(e, shapeSpec);
      });
    }
  }

  function initiateDirectionalDrag(initialEvent, shapeSpec){
    const pointerId = initialEvent.pointerId;
    const startX = initialEvent.clientX;
    const startY = initialEvent.clientY;
    let resolved = false;

    const move = (evt)=>{
      if (evt.pointerId !== pointerId || resolved) return;
      const dx = evt.clientX - startX;
      const dy = evt.clientY - startY;
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      if (Math.abs(dy) >= Math.abs(dx)){
        resolved = true;
        cleanup();
        evt.preventDefault();
        startDragFromSwatch(evt, shapeSpec);
      } else {
        resolved = true;
        cleanup();
      }
    };

    const up = (evt)=>{
      if (evt.pointerId !== pointerId) return;
      cleanup();
    };

    const cancel = (evt)=>{
      if (evt.pointerId !== pointerId) return;
      cleanup();
    };

    function cleanup(){
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', cancel, true);
    }

    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true);
  }

  // create helper element that follows pointer
  function startDragFromSwatch(e, shapeSpec){
    const pointerId = e.pointerId ?? Date.now();
    const helper = document.createElement('div');
    helper.className = 'dragging-helper';
    helper.style.width = `${shapeSpec.size}px`;
    helper.style.height = `${shapeSpec.size}px`;
    helper.style.background = shapeSpec.color;
    helper.style.borderRadius = shapeSpec.type === 'circle' ? '50%' : '0';
    helper.style.display = 'flex';
    helper.style.alignItems = 'center';
    helper.style.justifyContent = 'center';

    if(shapeSpec.type === 'triangle' || shapeSpec.type === 'hexagon'){
      // use svg inside helper
      helper.style.background = 'transparent';
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('width', shapeSpec.size);
      svg.setAttribute('height', shapeSpec.size);
      if(shapeSpec.type === 'triangle'){
        const pts = `${shapeSpec.size/2},0 ${shapeSpec.size},${shapeSpec.size} 0,${shapeSpec.size}`;
        const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('fill', shapeSpec.color);
        svg.appendChild(poly);
      } else {
        const r = shapeSpec.size/2; const cx=r; const cy=r; let pts=[]; for(let k=0;k<6;k++) pts.push([cx + r*Math.cos(Math.PI/3*k - Math.PI/6), cy + r*Math.sin(Math.PI/3*k - Math.PI/6)].join(','));
        const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
        poly.setAttribute('points', pts.join(' ')); poly.setAttribute('fill', shapeSpec.color); svg.appendChild(poly);
      }
      helper.appendChild(svg);
    }

    document.body.appendChild(helper);
    document.body.classList.add('dragging-touch-block');

    const updatePosition = (evt) => {
      helper.style.left = evt.clientX + 'px';
      helper.style.top = evt.clientY + 'px';
    };
    updatePosition(e);

    const move = (evt) => {
      if (evt.pointerId !== pointerId) return;
      evt.preventDefault();
      updatePosition(evt);
    };

    const up = (evt) => {
      if (evt.pointerId !== pointerId) return;
      finishDrag(evt);
    };

    const cancel = (evt) => {
      if (evt.pointerId !== pointerId) return;
      cleanupDrag();
    };

    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);

    function finishDrag(evt){
      const rect = canvasEl.getBoundingClientRect();
      const inside = evt.clientX >= rect.left && evt.clientX <= rect.right && evt.clientY >= rect.top && evt.clientY <= rect.bottom;
      cleanupDrag();
      if(inside){
        const x = evt.clientX - rect.left - shapeSpec.size/2;
        const y = evt.clientY - rect.top - shapeSpec.size/2;
        placeShapeOnCanvas(Object.assign({}, shapeSpec, {x,y}));
      }
    }

    function cleanupDrag(){
      document.body.classList.remove('dragging-touch-block');
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      helper.remove();
    }
  }

  function placeShapeOnCanvas(spec){
    // enforce bounds
    const rect = canvasEl.getBoundingClientRect();
    const w = spec.size, h = spec.size;
    let x = Math.max(0, Math.min(rect.width - w, spec.x));
    let y = Math.max(0, Math.min(rect.height - h, spec.y));
    // lock any previously placed shapes so they become untouchable
    state.placed.forEach(s => {
      s.locked = true;
      const pel = canvasEl.querySelector(`.placed-shape[data-id="${s.id}"]`);
      if(pel){ pel.classList.add('locked'); pel.style.cursor = 'default'; }
    });

    const id = idCounter++;
    const shape = { id, type: spec.type, color: spec.color, w, h, x, y, locked: false };
  state.placed.push(shape);
  renderPlacedShape(shape);
  renderCanvasImage();
  // select the newly placed shape and show size slider for immediate adjustment
  state.suppressNextDeselect = true;
  selectPlacedShape(shape.id);
    // focus slider on desktop keyboards only
    if (!window.matchMedia('(pointer: coarse)').matches) {
      try { sizeSlider.focus(); } catch(e){}
    }
  }

  function renderPlacedShape(shape){
    const el = document.createElement('div');
    el.className = 'placed-shape';
    el.dataset.id = shape.id;
    el.style.left = `${shape.x}px`;
    el.style.top = `${shape.y}px`;
    el.style.width = `${shape.w}px`;
    el.style.height = `${shape.h}px`;
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.cursor = 'grab';

    // render inner visuals
    if(shape.type === 'circle'){
      const inner = document.createElement('div');
      inner.style.width = '100%'; inner.style.height = '100%'; inner.style.background = shape.color; inner.style.borderRadius = '50%';
      el.appendChild(inner);
    } else if(shape.type === 'square'){
      const inner = document.createElement('div');
      inner.style.width = '100%'; inner.style.height = '100%'; inner.style.background = shape.color;
      el.appendChild(inner);
    } else if(shape.type === 'triangle'){
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('width', shape.w); svg.setAttribute('height', shape.h);
      const pts = `${shape.w/2},0 ${shape.w},${shape.h} 0,${shape.h}`;
      const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
      poly.setAttribute('points', pts); poly.setAttribute('fill', shape.color);
      svg.appendChild(poly);
      el.appendChild(svg);
    } else if(shape.type === 'hexagon'){
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('width', shape.w); svg.setAttribute('height', shape.h);
      const r = shape.w/2; const cx = r, cy = r; let pts = [];
      for(let k=0;k<6;k++) pts.push([cx + r*Math.cos(Math.PI/3*k - Math.PI/6), cy + r*Math.sin(Math.PI/3*k - Math.PI/6)].join(','));
      const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
      poly.setAttribute('points', pts.join(' ')); poly.setAttribute('fill', shape.color);
      svg.appendChild(poly);
      el.appendChild(svg);
    }

    // selection (NO movement allowed after placement). Clicking selects the shape and shows size slider.
    el.addEventListener('click', (ev)=>{
      ev.stopPropagation();
      selectPlacedShape(shape.id);
    });

    canvasEl.appendChild(el);
  }

  // selection and resizing logic
  const sizeControl = document.getElementById('sizeControl');
  const sizeSlider = document.getElementById('sizeSlider');
  const sizeValue = document.getElementById('sizeValue');

  function selectPlacedShape(id){
    // deselect previous
    const prev = canvasEl.querySelector('.placed-shape.selected');
    if(prev) prev.classList.remove('selected');
    const el = canvasEl.querySelector(`.placed-shape[data-id="${id}"]`);
    if(!el) { state.selectedId = null; sizeControl.style.display = 'none'; return; }
    const shp = state.placed.find(s=>s.id===id);
    if(!shp) { state.selectedId = null; sizeControl.style.display = 'none'; return; }
    // do not allow selecting locked shapes
    if(shp.locked) return;
    // mark selected and show slider
    el.classList.add('selected');
    state.selectedId = id;
    // show slider and position it slightly below the placed shape (centered horizontally)
    sizeControl.style.display = 'flex';
    sizeSlider.value = shp.w;
    sizeValue.textContent = shp.w;

    const shouldFloatNearShape = !window.matchMedia('(max-width: 540px)').matches;
    if (shouldFloatNearShape) {
      sizeControl.style.bottom = '';
      // position the control near the shape: below it by 8px, horizontally centered on the shape
      requestAnimationFrame(()=>{
        const canvasRect = canvasEl.getBoundingClientRect();
        const ctrlRect = sizeControl.getBoundingClientRect();
        let left = canvasRect.left + shp.x + shp.w/2;
        let top = canvasRect.top + shp.y + shp.h + 8; // below shape
        if(top + ctrlRect.height > window.innerHeight - 8){
          top = canvasRect.top + shp.y - ctrlRect.height - 8;
        }
        const minLeft = ctrlRect.width/2 + 8;
        const maxLeft = window.innerWidth - ctrlRect.width/2 - 8;
        left = Math.max(minLeft, Math.min(maxLeft, left));
        sizeControl.style.left = (left + window.scrollX) + 'px';
        sizeControl.style.top = (top + window.scrollY) + 'px';
      });
    } else {
      sizeControl.style.top = '';
      sizeControl.style.left = '';
      sizeControl.style.bottom = '16px';
    }
  }

  // clicking outside canvas deselects (but don't hide immediately after placement)
  document.addEventListener('click', (e)=>{
    if(state.suppressNextDeselect){
      state.suppressNextDeselect = false;
      return;
    }
    // ignore clicks on placed shapes or on the size control itself
    if(e.target.closest('.placed-shape')) return;
    if(sizeControl.contains(e.target)) return;

    const prev = canvasEl.querySelector('.placed-shape.selected');
    if(prev) prev.classList.remove('selected');
    state.selectedId = null;
    sizeControl.style.display = 'none';
  });

  sizeSlider.addEventListener('input', (e)=>{
    const val = Number(e.target.value);
    sizeValue.textContent = val;
    if(!state.selectedId) return;
    const shp = state.placed.find(s=>s.id === state.selectedId);
    if(!shp) return;
    // resize from center: compute center then set new width/height and adjust x/y so center stays
    const cx = shp.x + shp.w/2;
    const cy = shp.y + shp.h/2;
    const newW = val; const newH = val;
    let newX = cx - newW/2;
    let newY = cy - newH/2;
    // keep center steady even if the shape overflows the canvas bounds
    shp.w = newW; shp.h = newH; shp.x = newX; shp.y = newY;
    // update DOM element
    const el = canvasEl.querySelector(`.placed-shape[data-id="${shp.id}"]`);
    if(!el) return;
    el.style.width = shp.w + 'px';
    el.style.height = shp.h + 'px';
    el.style.left = shp.x + 'px';
    el.style.top = shp.y + 'px';
    // update inner visuals accordingly
    if(shp.type === 'circle' || shp.type === 'square'){
      const inner = el.firstElementChild;
      if(inner) { inner.style.width = '100%'; inner.style.height = '100%'; }
    } else if(shp.type === 'triangle'){
      const svg = el.querySelector('svg');
      if(svg){ svg.setAttribute('width', shp.w); svg.setAttribute('height', shp.h);
        const pts = `${shp.w/2},0 ${shp.w},${shp.h} 0,${shp.h}`;
        const poly = svg.querySelector('polygon'); if(poly) poly.setAttribute('points', pts);
      }
    } else if(shp.type === 'hexagon'){
      const svg = el.querySelector('svg');
      if(svg){ svg.setAttribute('width', shp.w); svg.setAttribute('height', shp.h);
        const r = shp.w/2; const cx = r, cy = r; let pts = [];
        for(let k=0;k<6;k++) pts.push([cx + r*Math.cos(Math.PI/3*k - Math.PI/6), cy + r*Math.sin(Math.PI/3*k - Math.PI/6)].join(','));
        const poly = svg.querySelector('polygon'); if(poly) poly.setAttribute('points', pts.join(' '));
      }
    }
    renderCanvasImage();
  });

  // NOTE: slider will remain visible until the next shape is placed (or user clicks outside).
  // The old behavior hid the slider on `change`; we keep it visible so the user can adjust
  // the newly placed shape until they place another shape.

  // draw placed shapes to offscreen canvas for export
  function renderCanvasImage(){
    const rect = canvasEl.getBoundingClientRect();
    const off = document.createElement('canvas');
    off.width = rect.width; off.height = rect.height;
    const ctx = off.getContext('2d');
    // white background
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,off.width,off.height);

    state.placed.forEach(s => {
      ctx.save();
      ctx.translate(s.x, s.y);
      if(s.type === 'circle'){
        ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(s.w/2, s.h/2, Math.min(s.w,s.h)/2, 0, Math.PI*2); ctx.fill();
      } else if(s.type === 'square'){
        ctx.fillStyle = s.color; ctx.fillRect(0,0,s.w,s.h);
      } else if(s.type === 'triangle'){
        ctx.fillStyle = s.color; ctx.beginPath(); ctx.moveTo(s.w/2,0); ctx.lineTo(s.w,s.h); ctx.lineTo(0,s.h); ctx.closePath(); ctx.fill();
      } else if(s.type === 'hexagon'){
        ctx.fillStyle = s.color; ctx.beginPath(); const r = s.w/2; const cx = r, cy = r; for(let k=0;k<6;k++){ const ang = Math.PI/3*k - Math.PI/6; const px = cx + r*Math.cos(ang); const py = cy + r*Math.sin(ang); if(k===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);} ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    });

    // store on state for download convenience
    state._offscreen = off;
  }

  // Undo functionality: up to 3 times
  function undo(){
    if(state.undoRemaining <= 0) return;
    if(state.placed.length === 0) return;
    const removed = state.placed.pop();
    // remove DOM element
    const el = canvasEl.querySelector(`.placed-shape[data-id=\"${removed.id}\"]`);
    if(el) el.remove();
      // if removed was selected, clear selection
      if(state.selectedId === removed.id){
        state.selectedId = null;
        const prev = canvasEl.querySelector('.placed-shape.selected');
        if(prev) prev.classList.remove('selected');
        const sizeControlEl = document.getElementById('sizeControl');
        if(sizeControlEl) sizeControlEl.style.display = 'none';
      }
      // after undo, if there is a previously placed shape, unlock it so it becomes adjustable again
      const last = state.placed[state.placed.length - 1];
      if(last){
        last.locked = false;
        const lel = canvasEl.querySelector(`.placed-shape[data-id=\"${last.id}\"]`);
        if(lel){ lel.classList.remove('locked'); lel.style.cursor = 'grab'; }
      }
      state.undoRemaining -= 1;
    undoCountEl.textContent = state.undoRemaining;
    renderCanvasImage();
    if(state.undoRemaining <= 0) undoBtn.disabled = true;
  }

  undoBtn.addEventListener('click', ()=> undo());

  regenBtn.addEventListener('click', ()=> genPalette(9));

  downloadBtn.addEventListener('click', ()=>{
    // ensure offscreen drawn
    renderCanvasImage();
    const off = state._offscreen;
    if(!off) return alert('画像がまだ生成されていません');
    const dataURL = off.toDataURL('image/jpeg', 0.92);
    const a = document.createElement('a');
    a.href = dataURL;
    a.download = 'canvas.jpg';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  // initialize
  genPalette(9);
  renderCanvasImage();

})();