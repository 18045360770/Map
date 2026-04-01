(() => {
  const statusEl = document.getElementById('status');
  const coordsEl = document.getElementById('coords');
  const pickNWBtn = document.getElementById('pickNW');
  const pickSEBtn = document.getElementById('pickSE');
  const fitOverlayBtn = document.getElementById('fitOverlay');
  const copyCornersBtn = document.getElementById('copyCorners');
  const saveCornersBtn = document.getElementById('saveCorners');
  const clearCornersBtn = document.getElementById('clearCorners');

  const STORAGE_KEY = 'floorplan:default:corners'; // NW,NE,SW,SE

  // 默认配置（如果后端接口不可用，就用这里的兜底值）
  const fallbackConfig = {
    zoomThreshold: 20,
    // 这里先给一个示例 bounds。你需要改成你平面图真实覆盖范围：
    // north/south: 纬度，east/west: 经度
    bounds: {
      north: 31.2304,
      south: 31.2294,
      east: 121.4740,
      west: 121.4728,
    },
    imageUrl: './assets/pingmaintu.png',
    initialView: {
      center: [31.2299, 121.4734],
      zoom: 16,
    },
    corners: null, // JSON string (NW,NE,SW,SE) or null
    locked: false,
  };

  const map = L.map('map', {
    zoomControl: true,
    preferCanvas: true,
  });

  const baseLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 22,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);

  let config = fallbackConfig;
  let overlay = null; // L.DistortableImageOverlay | L.ImageOverlay
  let overlayVisible = false;
  let pendingPick = null; // 'NW' | 'SE' | null
  let picked = { NW: null, SE: null };

  const distortableAvailable = typeof L.distortableImageOverlay === 'function';

  function isValidLatLng(obj) {
    return obj
      && typeof obj.lat === 'number'
      && typeof obj.lng === 'number'
      && Number.isFinite(obj.lat)
      && Number.isFinite(obj.lng)
      && obj.lat <= 90 && obj.lat >= -90
      && obj.lng <= 180 && obj.lng >= -180;
  }

  function parseCorners(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || arr.length !== 4) return null;
      const corners = arr.map((c) => ({ lat: c?.lat, lng: c?.lng }));
      if (!corners.every(isValidLatLng)) return null;
      return corners.map((c) => L.latLng(c.lat, c.lng));
    } catch {
      return null;
    }
  }

  function ensureOverlay() {
    if (overlay) return;
    if (distortableAvailable) {
      const savedCorners = loadSavedCorners();
      const configuredCorners = parseCorners(config.corners);
      overlay = L.distortableImageOverlay(config.imageUrl, {
        corners: configuredCorners || savedCorners || boundsToCorners(config.bounds),
        mode: config.locked ? 'lock' : 'freeRotate',
        selected: !config.locked,
        editable: !config.locked,
        suppressToolbar: !!config.locked,
        // 只保留常用动作，避免工具条太复杂
        actions: [L.FreeRotateAction, L.DistortAction, L.OpacityAction, L.BorderAction, L.LockAction, L.ExportAction],
      }).addTo(map);

      overlay.on('update', () => {
        // update 事件在拖拽/旋转/变形后触发
        const corners = overlay.getCorners();
        const b = cornersToBounds(corners);
        statusEl.textContent = `室内平面图模式（可拖拽旋转）：bounds N${fmt(b.north)} S${fmt(b.south)} E${fmt(b.east)} W${fmt(b.west)}`;
      });

      // 观测图片是否成功加载（能快速判断“看不到”是不是资源没加载）
      overlay.on('load', () => {
        statusEl.textContent = '平面图已加载（可拖拽旋转/拉四角）';
      });
      overlay.on('error', () => {
        statusEl.textContent = `平面图加载失败：${config.imageUrl}`;
      });
    } else {
      // CDN/网络偶发导致插件加载失败时，自动降级为普通 ImageOverlay（不支持旋转）
      overlay = L.imageOverlay(config.imageUrl, L.latLngBounds(
        L.latLng(config.bounds.south, config.bounds.west),
        L.latLng(config.bounds.north, config.bounds.east)
      ), { opacity: 1, interactive: false }).addTo(map);
      statusEl.textContent = '室内平面图模式（降级：旋转插件未加载，当前仅支持矩形叠加）';
    }
  }

  function setOverlayVisible(visible) {
    if (visible === overlayVisible) return;
    overlayVisible = visible;

    if (visible) {
      ensureOverlay();
      if (overlay && !map.hasLayer(overlay)) overlay.addTo(map);
      if (overlay && typeof overlay.bringToFront === 'function') overlay.bringToFront();
      if (overlay && typeof overlay.setOpacity === 'function') overlay.setOpacity(1);
      if (distortableAvailable && overlay && overlay.editing) {
        try {
          if (config.locked) overlay.editing.disable();
          else overlay.editing.enable();
        } catch {}
      }
      if (distortableAvailable && overlay && typeof overlay.select === 'function' && !config.locked) overlay.select();
      baseLayer.setOpacity(0.25);
      statusEl.textContent = distortableAvailable
        ? (config.locked
          ? `室内平面图模式（已锁定位置，zoom >= ${config.zoomThreshold}）`
          : `室内平面图模式（zoom >= ${config.zoomThreshold}，可拖拽旋转）`)
        : `室内平面图模式（zoom >= ${config.zoomThreshold}，降级矩形叠加）`;
    } else {
      if (overlay && typeof overlay.setOpacity === 'function') overlay.setOpacity(0);
      if (distortableAvailable && overlay && overlay.editing) {
        try { overlay.editing.disable(); } catch {}
      }
      baseLayer.setOpacity(1);
      statusEl.textContent = `GIS 模式（zoom < ${config.zoomThreshold}）`;
    }
  }

  function refreshMode() {
    const z = map.getZoom();
    setOverlayVisible(z >= config.zoomThreshold);
  }

  function fmt(n, digits = 6) {
    return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : '---';
  }

  function updateCoords(latlng) {
    coordsEl.textContent = `lat: ${fmt(latlng?.lat)}, lng: ${fmt(latlng?.lng)}`;
  }

  function setPickMode(mode) {
    pendingPick = mode;
    const hint = mode === 'NW'
      ? '请在地图上点击：平面图覆盖范围的 左上角(NW)'
      : '请在地图上点击：平面图覆盖范围的 右下角(SE)';
    statusEl.textContent = hint;
  }

  function computeBoundsFromPicked() {
    if (!picked.NW || !picked.SE) return null;
    const north = Math.max(picked.NW.lat, picked.SE.lat);
    const south = Math.min(picked.NW.lat, picked.SE.lat);
    const east = Math.max(picked.NW.lng, picked.SE.lng);
    const west = Math.min(picked.NW.lng, picked.SE.lng);
    return { north, south, east, west };
  }

  function boundsToCorners(b) {
    // DistortableImage expects corners in NW, NE, SW, SE order (Z shape)
    return [
      L.latLng(b.north, b.west), // NW
      L.latLng(b.north, b.east), // NE
      L.latLng(b.south, b.west), // SW
      L.latLng(b.south, b.east), // SE
    ];
  }

  function cornersToBounds(corners) {
    const lats = corners.map((c) => c.lat);
    const lngs = corners.map((c) => c.lng);
    return {
      north: Math.max(...lats),
      south: Math.min(...lats),
      east: Math.max(...lngs),
      west: Math.min(...lngs),
    };
  }

  function cornersToProperties(corners) {
    // corners: [NW, NE, SW, SE]
    const json = JSON.stringify(corners.map((c) => ({ lat: c.lat, lng: c.lng })));
    const lines = [
      `# corners (NW,NE,SW,SE)`,
      `app.floorplan.default.corners=${json}`,
      ``,
      `# bounds (axis-aligned,仅用于初始兜底；旋转后请用 corners)`,
      `app.floorplan.default.bounds.north=${cornersToBounds(corners).north}`,
      `app.floorplan.default.bounds.south=${cornersToBounds(corners).south}`,
      `app.floorplan.default.bounds.east=${cornersToBounds(corners).east}`,
      `app.floorplan.default.bounds.west=${cornersToBounds(corners).west}`,
    ];
    return lines.join('\n');
  }

  function loadSavedCorners() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || arr.length !== 4) return null;
      const corners = arr.map((c) => ({ lat: c?.lat, lng: c?.lng }));
      if (!corners.every(isValidLatLng)) return null;
      return corners.map((c) => L.latLng(c.lat, c.lng));
    } catch {
      return null;
    }
  }

  function saveCorners(corners) {
    const arr = corners.map((c) => ({ lat: c.lat, lng: c.lng }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function loadConfig() {
    try {
      const resp = await fetch('/api/floorplans/default', { headers: { 'Accept': 'application/json' } });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.bounds || !data.imageUrl || !data.zoomThreshold) throw new Error('bad payload');
      config = {
        ...fallbackConfig,
        ...data,
        initialView: data.initialView || fallbackConfig.initialView,
      };
      statusEl.textContent = '配置已从后端加载';
    } catch (e) {
      statusEl.textContent = '后端配置不可用，使用页面内置配置';
    }
  }

  (async () => {
    await loadConfig();
    map.setView(config.initialView.center, config.initialView.zoom);

    map.on('mousemove', (e) => updateCoords(e.latlng));
    map.on('mouseout', () => updateCoords(null));
    map.on('click', async (e) => {
      if (!pendingPick) return;
      picked[pendingPick] = e.latlng;
      const which = pendingPick;
      pendingPick = null;

      const b = computeBoundsFromPicked();
      if (!b) {
        statusEl.textContent = which === 'NW'
          ? `已记录 NW: (${fmt(picked.NW.lat)}, ${fmt(picked.NW.lng)})，请再点“取右下角(SE)”`
          : `已记录 SE: (${fmt(picked.SE.lat)}, ${fmt(picked.SE.lng)})，请再点“取左上角(NW)”`;
        return;
      }

      const props = [
        `app.floorplan.default.bounds.north=${b.north}`,
        `app.floorplan.default.bounds.south=${b.south}`,
        `app.floorplan.default.bounds.east=${b.east}`,
        `app.floorplan.default.bounds.west=${b.west}`,
      ].join('\n');

      // 立即应用：如果 overlay 已存在，用 corners 初始化（轴对齐矩形）
      config = { ...config, bounds: b };
      if (overlay) {
        overlay.setCorners(boundsToCorners(b));
      }

      const ok = await copyText(props);
      statusEl.textContent = ok
        ? '已计算 bounds 并复制到剪贴板，粘贴到 application.properties 即可'
        : '已计算 bounds（无法自动复制，请打开控制台查看输出）';
      console.log('Computed bounds properties:\n' + props);
    });

    pickNWBtn.addEventListener('click', () => setPickMode('NW'));
    pickSEBtn.addEventListener('click', () => setPickMode('SE'));
    fitOverlayBtn.addEventListener('click', () => {
      // 强制进入室内模式并定位，避免 overlay 透明导致“定位了但看不到”
      setOverlayVisible(true);
      if (!overlay) return;
      // 尽量把视角移到平面图附近，避免“其实加载了但在视野外”
      if (distortableAvailable && typeof overlay.getCorners === 'function') {
        const b = cornersToBounds(overlay.getCorners());
        map.fitBounds(L.latLngBounds(
          L.latLng(b.south, b.west),
          L.latLng(b.north, b.east)
        ), { padding: [20, 20] });
      } else if (typeof overlay.getBounds === 'function') {
        map.fitBounds(overlay.getBounds(), { padding: [20, 20] });
      }
    });
    copyCornersBtn.addEventListener('click', async () => {
      if (!overlay) {
        statusEl.textContent = '请先缩放到阈值进入室内平面图模式，再复制角点';
        return;
      }
      if (!distortableAvailable || typeof overlay.getCorners !== 'function') {
        statusEl.textContent = '当前为降级矩形叠加，无法导出旋转角点；请检查网络/CDN后刷新页面';
        return;
      }
      const corners = overlay.getCorners();
      const text = cornersToProperties(corners);
      const ok = await copyText(text);
      statusEl.textContent = ok ? '已复制 corners + bounds 到剪贴板' : '复制失败，请看控制台输出';
      console.log('Export corners:\n' + text);
    });
    saveCornersBtn.addEventListener('click', () => {
      if (!overlay) {
        statusEl.textContent = '请先缩放到阈值进入室内平面图模式，再保存角点';
        return;
      }
      if (!distortableAvailable || typeof overlay.getCorners !== 'function') {
        statusEl.textContent = '当前为降级矩形叠加，无法保存旋转角点；请检查网络/CDN后刷新页面';
        return;
      }
      saveCorners(overlay.getCorners());
      statusEl.textContent = '已保存角点（localStorage），刷新页面会自动恢复';
    });
    clearCornersBtn.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      // 清掉后也同步恢复到配置里的矩形 corners，避免还在用旧 overlay
      if (overlay && distortableAvailable && typeof overlay.setCorners === 'function') {
        overlay.setCorners(boundsToCorners(config.bounds));
      }
      statusEl.textContent = '已清除已保存角点（localStorage），已恢复为配置的初始位置';
    });

    map.on('zoomend', refreshMode);
    refreshMode();
  })();
})();

