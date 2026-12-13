/* ==========================================================================
   HidroOps - Controlador Principal de la Aplicación
   Conecta eventos reactivos, navegación, cronómetro, almacenamiento y SW
   ========================================================================== */

(function () {
  'use strict';

  var Storage = window.HidroStorage;
  var MathPTAP = window.HidroMathPTAP;
  var MathPTAR = window.HidroMathPTAR;
  var UI = window.HidroUI;

  var state = {
    mode: 'ptap',
    aforoUnit: 'L',
    perillasMode: '1',
    recetaEstado: 'solido',
    recetaTab: 'tab-receta-base',
    rellenoTipo: 'gastado',
    autonomiaMode: 'litros',
    concMode: 'resultante',
    selectedRecipeId: '',
    lastAforoLs: 0,
    swByMode: {
      ptap: { running: false, elapsedMs: 0, startEpoch: 0, timerId: null },
      ptar: { running: false, elapsedMs: 0, startEpoch: 0, timerId: null }
    },
    currentView: 'view-menu-ptap',
    hasModuleHistory: false,
    lastBackPressTime: 0
  };

  function $(id) {
    return document.getElementById(id);
  }

  /* ------------------------------------------------------------------------
     1. Cambio de Modo (PTAP / PTAR) y Navegación de Vistas
     ------------------------------------------------------------------------ */
  function setMode(mode, goToMenu) {
    state.mode = mode === 'ptar' ? 'ptar' : 'ptap';
    document.body.setAttribute('data-mode', state.mode);

    var headerLabel = $('header-mode-label');
    if (headerLabel) {
      headerLabel.textContent = state.mode === 'ptar' ? 'Agua Residual · PTAR' : 'Agua Potable · PTAP';
    }

    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.mode === 'ptar' ? '#0F766E' : '#1E3A5F');
    }

    var modeBtns = document.querySelectorAll('[data-mode-btn]');
    for (var i = 0; i < modeBtns.length; i++) {
      var btn = modeBtns[i];
      var isTarget = btn.getAttribute('data-mode-btn') === state.mode;
      btn.classList.toggle('is-active', isTarget);
      btn.setAttribute('aria-pressed', isTarget ? 'true' : 'false');
    }

    Storage.savePrefs({ mode: state.mode });
    syncStopwatchOnModeSwitch();
    refreshRecipesUI();
    refreshHistoryUI();

    if (goToMenu !== false) {
      navigateTo(state.mode === 'ptar' ? 'view-menu-ptar' : 'view-menu-ptap');
    }
  }

  function getMenuViewId() {
    return state.mode === 'ptar' ? 'view-menu-ptar' : 'view-menu-ptap';
  }

  function isMenuView(viewId) {
    return viewId === 'view-menu-ptap' || viewId === 'view-menu-ptar';
  }

  function getBaseUrl() {
    return window.location.href.split('#')[0];
  }

  function clearHistoryState(menuViewId) {
    state.hasModuleHistory = false;
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState({ vista: menuViewId }, '', getBaseUrl());
    }
  }

  function goBackToMenu() {
    var hasModuleState = state.hasModuleHistory ||
      (window.history && window.history.state && window.history.state.vista && !isMenuView(window.history.state.vista));

    if (hasModuleState && window.history && typeof window.history.back === 'function') {
      window.history.back();
      return;
    }

    var menuId = getMenuViewId();
    clearHistoryState(menuId);
    navigateTo(menuId, { skipHistory: true });
  }

  function navigateTo(viewId, options) {
    var opts = options || {};
    var prevView = state.currentView;
    state.currentView = viewId;

    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) {
      views[i].hidden = views[i].id !== viewId;
    }

    if (!opts.skipHistory && window.history) {
      if (!isMenuView(viewId)) {
        if (isMenuView(prevView) && !state.hasModuleHistory && typeof window.history.pushState === 'function') {
          window.history.pushState({ vista: viewId }, '', '#' + viewId);
          state.hasModuleHistory = true;
        } else if (typeof window.history.replaceState === 'function') {
          window.history.replaceState({ vista: viewId }, '', '#' + viewId);
          state.hasModuleHistory = true;
        }
      } else {
        clearHistoryState(viewId);
      }
    }

    if (prevView === 'view-aforo' && viewId !== 'view-aforo') {
      stopStopwatch(state.mode);
    }

    if (viewId === 'view-aforo') {
      updateStopwatchUI();
    } else if (viewId === 'view-historico-ptap' || viewId === 'view-historico-ptar') {
      refreshHistoryUI();
    }
    window.scrollTo(0, 0);
  }

  function setSegmentedActive(attrName, value) {
    var btns = document.querySelectorAll('[' + attrName + ']');
    for (var i = 0; i < btns.length; i++) {
      var active = btns[i].getAttribute(attrName) === value;
      btns[i].classList.toggle('is-active', active);
      btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  /* ------------------------------------------------------------------------
     2. Aforo Volumétrico y Cronómetro Integrado (1 botón por modo PTAP/PTAR)
     ------------------------------------------------------------------------ */
  var SW_RING_CIRCUMFERENCE = 2 * Math.PI * 60;

  function getSw(mode) {
    return state.swByMode[mode || state.mode];
  }

  function formatStopwatch(ms) {
    var secs = Math.max(0, ms) / 1000;
    return secs < 10 ? '0' + secs.toFixed(1) : secs.toFixed(1);
  }

  function getStopwatchStateName(sw) {
    if (sw.running) return 'running';
    if (sw.elapsedMs > 0) return 'stopped';
    return 'idle';
  }

  function updateStopwatchUI() {
    var sw = getSw(state.mode);
    var swState = getStopwatchStateName(sw);

    var container = $('aforo-stopwatch');
    if (container) {
      container.setAttribute('data-sw-state', swState);
    }

    var display = $('aforo-stopwatch-display');
    if (display) {
      display.textContent = formatStopwatch(sw.elapsedMs);
    }

    var statusEl = $('aforo-sw-status');
    if (statusEl) {
      statusEl.textContent = swState === 'running'
        ? 'Midiendo'
        : (swState === 'stopped' ? 'Registrado' : 'Listo');
    }

    var btn = $('aforo-sw-btn');
    if (btn) {
      if (swState === 'running') {
        btn.textContent = '⏹ DETENER';
      } else if (swState === 'stopped') {
        btn.textContent = '↺ REINICIAR A 0.0 s';
      } else {
        btn.textContent = '▶ INICIAR AFORO';
      }
    }

    var resumeBtn = $('aforo-sw-resume');
    if (resumeBtn) {
      resumeBtn.hidden = swState !== 'stopped';
    }

    var progressEl = $('aforo-sw-progress');
    if (progressEl) {
      var progress = 0;
      if (sw.elapsedMs > 0) {
        var modSec = (sw.elapsedMs / 1000) % 60;
        progress = modSec === 0 ? 1 : modSec / 60;
      }
      var offset = SW_RING_CIRCUMFERENCE * (1 - progress);
      progressEl.style.strokeDasharray = SW_RING_CIRCUMFERENCE.toFixed(2);
      progressEl.style.strokeDashoffset = offset.toFixed(2);
    }
  }

  function syncTiempoInputFromSw() {
    var sw = getSw(state.mode);
    var tiempoInput = $('aforo-tiempo');
    if (!tiempoInput) return;
    tiempoInput.value = (sw.elapsedMs > 0 || sw.running) ? (sw.elapsedMs / 1000).toFixed(1) : '';
    recalcAforo();
  }

  function syncStopwatchOnModeSwitch() {
    updateStopwatchUI();
    syncTiempoInputFromSw();
  }

  function nowMs() {
    if (window.performance && typeof window.performance.now === 'function') {
      return window.performance.now();
    }
    return Date.now();
  }

  function startStopwatch(targetMode) {
    var mode = targetMode || state.mode;
    var sw = getSw(mode);
    if (sw.running) return;
    if (sw.timerId) {
      clearInterval(sw.timerId);
      sw.timerId = null;
    }
    sw.running = true;
    sw.startEpoch = nowMs() - sw.elapsedMs;
    sw.timerId = setInterval(function () {
      sw.elapsedMs = nowMs() - sw.startEpoch;
      if (state.mode === mode) {
        updateStopwatchUI();
        syncTiempoInputFromSw();
      }
    }, 100);
    if (state.mode === mode) {
      updateStopwatchUI();
    }
  }

  function stopStopwatch(targetMode, skipInputSync) {
    var mode = targetMode || state.mode;
    var sw = getSw(mode);
    if (sw.timerId) {
      clearInterval(sw.timerId);
      sw.timerId = null;
    }
    if (!sw.running) return;
    sw.running = false;
    sw.elapsedMs = nowMs() - sw.startEpoch;
    if (state.mode === mode) {
      updateStopwatchUI();
      if (!skipInputSync) {
        syncTiempoInputFromSw();
      }
    }
  }

  function resetStopwatch(targetMode) {
    var mode = targetMode || state.mode;
    var sw = getSw(mode);
    sw.running = false;
    clearInterval(sw.timerId);
    sw.timerId = null;
    sw.elapsedMs = 0;
    if (state.mode === mode) {
      updateStopwatchUI();
      syncTiempoInputFromSw();
    }
  }

  function handleStopwatchMainClick() {
    var sw = getSw(state.mode);
    var swState = getStopwatchStateName(sw);
    if (swState === 'idle') {
      startStopwatch(state.mode);
    } else if (swState === 'running') {
      stopStopwatch(state.mode);
    } else {
      resetStopwatch(state.mode);
    }
  }

  function handleAforoTiempoInput() {
    var sw = getSw(state.mode);
    if (sw.running) {
      stopStopwatch(state.mode, true);
    }
    var raw = $('aforo-tiempo').value;
    var parsed = parseFloat(raw);
    sw.elapsedMs = (!isNaN(parsed) && parsed > 0) ? Math.round(parsed * 1000) : 0;
    updateStopwatchUI();
    recalcAforo();
  }

  function recalcAforo() {
    var vol = $('aforo-volumen').value;
    var seg = $('aforo-tiempo').value;
    var res = MathPTAP.calcAforo(vol, state.aforoUnit, seg);
    state.lastAforoLs = res.valid ? res.ls : 0;
    UI.renderAforoResult(res);
    return res;
  }

  /* ------------------------------------------------------------------------
     3. Dosificación Ramificada (Pasos A, B y C)
     ------------------------------------------------------------------------ */
  function recalcDosificacionPasoA(autoSync) {
    var muestra = $('dosis-muestra-ml').value;
    var quimico = $('dosis-quimico-ml').value;
    var dosis = MathPTAP.calcEstandar1000(muestra, quimico);
    UI.renderDosificacionPasoA(dosis);

    if (autoSync && dosis !== null && isFinite(dosis)) {
      $('dosis-objetivo-mll').value = dosis.toFixed(2);
      recalcDosificacionPasoB(true);
    }
    return dosis;
  }

  function recalcDosificacionPasoB(autoSync) {
    var caudal = $('dosis-caudal-ls').value;
    var dosis = $('dosis-objetivo-mll').value;
    if (caudal !== '') {
      Storage.savePrefs({ lastFlowLs: caudal });
    }
    var res = MathPTAP.calcInyeccion(caudal, dosis);
    UI.renderDosificacionPasoB(res);

    if (autoSync && res.valid) {
      $('dosis-inyeccion-lh').value = res.lh.toFixed(2);
      recalcDosificacionPasoC();
    }
    return res;
  }

  function recalcDosificacionPasoC() {
    var maxLh = $('dosis-bomba-max-lh').value;
    var reqLh = $('dosis-inyeccion-lh').value;
    if (maxLh !== '') {
      Storage.savePrefs({ lastPumpMaxLh: maxLh });
    }
    var res = MathPTAP.calcPerillas(reqLh, maxLh);
    UI.renderDosificacionPasoC(res, state.perillasMode);
    return res;
  }

  /* ------------------------------------------------------------------------
     4. Recetario Configurable de Canecas
     ------------------------------------------------------------------------ */
  function refreshRecipesUI() {
    var recipes = Storage.getRecipes(state.mode);
    UI.renderRecipesSelect(recipes, state.selectedRecipeId);
  }

  function updateRecipeUnitAddons() {
    var unit = state.recetaEstado === 'liquido' ? 'L' : 'kg';
    $('receta-quimico-unit').textContent = unit;
    $('receta-tengo-unit').textContent = unit;
  }

  function recalcRecetario() {
    var qBase = Number($('receta-quimico').value) || 0;
    var aBase = Number($('receta-agua').value) || 0;

    // Tab 1: Receta Base y escalado
    var aguaDeseada = $('receta-escalar-litros').value;
    var resEscala = MathPTAP.calcEscalarReceta(qBase, aBase, aguaDeseada);
    UI.renderRecetaBase(resEscala, state.recetaEstado, qBase, aBase);

    // Tab 2: Tengo X Químico
    var qDisp = $('receta-tengo-cantidad').value;
    var resInversa = MathPTAP.calcRecetaInversa(qBase, aBase, qDisp);
    UI.renderRecetaInversa(resInversa, state.recetaEstado);

    // Tab 3: Rellenar Caneca %
    var pctRaw = Number($('receta-relleno-pct').value);
    var pctGastado = pctRaw;
    if (state.rellenoTipo === 'queda' && !isNaN(pctRaw) && $('receta-relleno-pct').value !== '') {
      pctGastado = 100 - pctRaw;
    }
    var resRelleno = $('receta-relleno-pct').value === ''
      ? { valid: false }
      : MathPTAP.calcRellenoCaneca(qBase, aBase, pctGastado);
    UI.renderRecetaRelleno(resRelleno, state.recetaEstado);
  }

  /* ------------------------------------------------------------------------
     5. Autonomía de Tanques
     ------------------------------------------------------------------------ */
  function recalcAutonomia() {
    var isPct = state.autonomiaMode === 'porcentaje';
    var nivel = isPct ? $('autonomia-pct').value : $('autonomia-litros').value;
    var cap = $('autonomia-capacidad').value;
    var gasto = $('autonomia-gasto').value;

    if (cap !== '') {
      Storage.savePrefs({ lastTankCapacityL: cap });
    }

    var res = MathPTAP.calcAutonomia(nivel, isPct, cap, gasto);
    UI.renderAutonomia(res);
    return res;
  }

  /* ------------------------------------------------------------------------
     6. IRCA (PTAP) y Remoción (PTAR)
     ------------------------------------------------------------------------ */
  function recalcIRCA() {
    var datos = {
      turbiedad: $('irca-turbiedad').value,
      cloro: $('irca-cloro').value,
      color: $('irca-color').value,
      ph: $('irca-ph').value,
      hierro: $('irca-hierro').value,
      manganeso: $('irca-manganeso').value,
      conductividad: $('irca-conductividad').value,
      temperatura: $('irca-temperatura').value
    };
    var res = MathPTAP.calcIRCA(datos);
    UI.renderIRCA(res);
    return { datos: datos, res: res };
  }

  function recalcRemocion() {
    var ent = $('remocion-entrada').value;
    var sal = $('remocion-salida').value;
    var res = MathPTAR.calcRemocion(ent, sal);
    UI.renderRemocion(res);
    return res;
  }

  function getVertimientoDatos() {
    return {
      ssed: $('vert-imhoff').value,
      odBioreactor: $('vert-od-bioreactor').value,
      odSalida: $('vert-od-salida').value,
      dqo: $('vert-dqo').value,
      tds: $('vert-tds').value,
      conductividad: $('vert-conductividad').value,
      ph: $('vert-ph').value,
      temperatura: $('vert-temp').value
    };
  }

  function recalcVertimiento() {
    var datos = getVertimientoDatos();
    var evalRes = MathPTAR.evaluarVertimiento(datos);
    UI.renderVertimiento(evalRes, datos.temperatura);
    return { datos: datos, evalRes: evalRes };
  }

  /* ------------------------------------------------------------------------
     6B. Cálculo de Concentración (Resultante y Preparar Objetivo)
     ------------------------------------------------------------------------ */
  function recalcConcentracion() {
    var labelEl = $('conc-resultado-label');
    var mainEl = $('conc-resultado-main');
    var c1Label = $('conc-chip1-label');
    var c1Val = $('conc-chip1-val');
    var c2Label = $('conc-chip2-label');
    var c2Val = $('conc-chip2-val');
    var notaEl = $('conc-resultado-nota');

    if (state.concMode === 'resultante') {
      var cant = parseFloat($('conc-res-quimico').value);
      var unidad = $('conc-res-unidad').value;
      var pureza = parseFloat($('conc-res-pureza').value);
      var aguaL = parseFloat($('conc-res-agua').value);

      labelEl.textContent = 'Concentración final obtenida';
      c1Label.textContent = 'En partes por millón';
      c2Label.textContent = 'Gramos / mL por litro';

      if (!(cant > 0) || !(aguaL > 0) || !(pureza > 0)) {
        mainEl.textContent = '0.00 %';
        c1Val.textContent = '0 ppm (mg/L)';
        c2Val.textContent = '0.00 g/L';
        notaEl.textContent = 'Ingresa cantidad de químico y litros de agua.';
        return { valid: false };
      }

      var gramosBrutos = (unidad === 'kg' || unidad === 'L') ? cant * 1000 : cant;
      var activoGramos = gramosBrutos * (pureza / 100);
      var gPorLitro = activoGramos / aguaL;
      var porcentaje = (gPorLitro / 1000) * 100;
      var ppm = gPorLitro * 1000;
      var sufijoTipo = (unidad === 'L' || unidad === 'mL') ? ' v/v' : ' p/v';

      mainEl.textContent = porcentaje.toFixed(2) + ' %' + sufijoTipo;
      c1Val.textContent = Math.round(ppm).toLocaleString('es-CO') + ' ppm';
      c2Val.textContent = gPorLitro.toFixed(2) + (unidad === 'L' || unidad === 'mL' ? ' mL/L' : ' g/L');
      notaEl.textContent = 'Mezcla de ' + cant + ' ' + unidad + ' (pureza ' + pureza + '%) en ' + aguaL + ' L de agua.';

      return {
        valid: true,
        resumen: 'Concentración: ' + porcentaje.toFixed(2) + '% (' + Math.round(ppm) + ' ppm)',
        detalle: notaEl.textContent
      };
    } else {
      var objVal = parseFloat($('conc-obj-valor').value);
      var objUnidad = $('conc-obj-unidad').value;
      var purezaObj = parseFloat($('conc-obj-pureza').value);
      var aguaObjL = parseFloat($('conc-obj-agua').value);

      labelEl.textContent = 'Producto comercial a agregar';
      c1Label.textContent = 'En gramos / mililitros';
      c2Label.textContent = 'Ingrediente activo puro';

      if (!(objVal > 0) || !(aguaObjL > 0) || !(purezaObj > 0)) {
        mainEl.textContent = '0.00 kg (o L)';
        c1Val.textContent = '0 g (o mL)';
        c2Val.textContent = '0.00 g';
        notaEl.textContent = 'Ingresa la concentración deseada y los litros de agua.';
        return { valid: false };
      }

      var pctObjetivo = objUnidad === 'ppm' ? (objVal / 10000) : objVal;
      var activoReqGramos = (pctObjetivo / 100) * (aguaObjL * 1000);
      var comercialGramos = activoReqGramos / (purezaObj / 100);
      var comercialKg = comercialGramos / 1000;

      mainEl.textContent = comercialKg.toFixed(3) + ' kg (o L)';
      c1Val.textContent = comercialGramos.toFixed(1) + ' g (o mL)';
      c2Val.textContent = activoReqGramos.toFixed(1) + ' g activos';
      notaEl.textContent = 'Para preparar ' + aguaObjL + ' L al ' + pctObjetivo.toFixed(3) + '% (' + Math.round(pctObjetivo * 10000) + ' ppm) con producto al ' + purezaObj + '%.';

      return {
        valid: true,
        resumen: 'Preparar al ' + pctObjetivo.toFixed(2) + '%: agregar ' + comercialKg.toFixed(3) + ' kg/L',
        detalle: notaEl.textContent
      };
    }
  }

  /* ------------------------------------------------------------------------
     7. Históricos y Portapapeles
     ------------------------------------------------------------------------ */
  function refreshHistoryUI() {
    UI.renderHistoryList('ptap', Storage.getHistory('ptap'));
    UI.renderHistoryList('ptar', Storage.getHistory('ptar'));
  }

  function copyShiftSummary(mode) {
    var list = Storage.getHistory(mode);
    var text = UI.formatHistorySummaryText(mode, list);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.showToast('Resumen de turno copiado al portapapeles.');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand('copy');
      UI.showToast('Resumen de turno copiado.');
    } catch (e) {
      UI.showToast('No se pudo copiar automáticamente.');
    }
    document.body.removeChild(ta);
  }

  /* ------------------------------------------------------------------------
     8. Registro de Eventos e Inicialización
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Selector PTAP / PTAR
    document.addEventListener('click', function (e) {
      var modeBtn = e.target.closest('[data-mode-btn]');
      if (modeBtn) {
        setMode(modeBtn.getAttribute('data-mode-btn'), true);
        return;
      }

      var navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        navigateTo(navBtn.getAttribute('data-nav'));
        return;
      }

      var backBtn = e.target.closest('[data-back-menu]');
      if (backBtn) {
        goBackToMenu();
        return;
      }

      var formulaBtn = e.target.closest('[data-formula-toggle]');
      if (formulaBtn) {
        var targetId = formulaBtn.getAttribute('data-formula-toggle');
        var box = $(targetId);
        if (box) {
          var willOpen = box.hidden;
          box.hidden = !willOpen;
          formulaBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        }
        return;
      }

      var swMainBtn = e.target.closest('#aforo-sw-btn');
      if (swMainBtn) {
        handleStopwatchMainClick();
        return;
      }

      var swResumeBtn = e.target.closest('#aforo-sw-resume');
      if (swResumeBtn) {
        startStopwatch(state.mode);
        return;
      }

      var delHistBtn = e.target.closest('[data-delete-history]');
      if (delHistBtn) {
        var hMode = delHistBtn.getAttribute('data-history-mode');
        var hId = delHistBtn.getAttribute('data-delete-history');
        Storage.deleteHistoryItem(hMode, hId);
        refreshHistoryUI();
        UI.showToast('Registro eliminado.');
        return;
      }
    });

    // Aforo
    var aforoUnitBtns = document.querySelectorAll('[data-aforo-unit]');
    for (var i = 0; i < aforoUnitBtns.length; i++) {
      aforoUnitBtns[i].addEventListener('click', function () {
        state.aforoUnit = this.getAttribute('data-aforo-unit');
        setSegmentedActive('data-aforo-unit', state.aforoUnit);
        $('aforo-unit-addon').textContent = state.aforoUnit;
        recalcAforo();
      });
    }

    $('aforo-volumen').addEventListener('input', recalcAforo);
    $('aforo-tiempo').addEventListener('input', handleAforoTiempoInput);

    $('btn-pasar-a-dosificacion').addEventListener('click', function () {
      var res = recalcAforo();
      if (!res.valid) {
        UI.showToast('Ingresa volumen y tiempo válidos primero.');
        return;
      }
      $('dosis-caudal-ls').value = res.ls.toFixed(2);
      Storage.savePrefs({ lastFlowLs: res.ls.toFixed(2) });
      recalcDosificacionPasoB(true);
      navigateTo('view-dosificacion');
      UI.showToast('Caudal transferido a Dosificación.');
    });

    $('btn-guardar-aforo').addEventListener('click', function () {
      var res = recalcAforo();
      if (!res.valid) {
        UI.showToast('Ingresa volumen y tiempo válidos para guardar.');
        return;
      }
      Storage.addHistory(state.mode, {
        modulo: 'Aforo Volumétrico',
        resumen: res.ls.toFixed(2) + ' L/s (' + res.lmin.toFixed(2) + ' L/min · ' + res.m3h.toFixed(2) + ' m³/h)',
        detalle: 'Volumen: ' + $('aforo-volumen').value + ' ' + state.aforoUnit + ' en ' + $('aforo-tiempo').value + ' s'
      });
      UI.showToast('Aforo guardado en histórico ' + state.mode.toUpperCase() + '.');
    });

    // Dosificación
    $('dosis-muestra-ml').addEventListener('input', function () { recalcDosificacionPasoA(true); });
    $('dosis-quimico-ml').addEventListener('input', function () { recalcDosificacionPasoA(true); });
    $('btn-conectar-paso-a').addEventListener('click', function () {
      var dosis = recalcDosificacionPasoA(false);
      if (dosis === null) {
        UI.showToast('Completa el Paso A primero.');
        return;
      }
      $('dosis-objetivo-mll').value = dosis.toFixed(2);
      recalcDosificacionPasoB(true);
      UI.showToast('Dosis aplicada al Paso B.');
    });

    $('dosis-caudal-ls').addEventListener('input', function () { recalcDosificacionPasoB(true); });
    $('dosis-objetivo-mll').addEventListener('input', function () { recalcDosificacionPasoB(true); });
    $('dosis-bomba-max-lh').addEventListener('input', recalcDosificacionPasoC);
    $('dosis-inyeccion-lh').addEventListener('input', recalcDosificacionPasoC);

    var perillasBtns = document.querySelectorAll('[data-perillas-mode]');
    for (var p = 0; p < perillasBtns.length; p++) {
      perillasBtns[p].addEventListener('click', function () {
        state.perillasMode = this.getAttribute('data-perillas-mode');
        setSegmentedActive('data-perillas-mode', state.perillasMode);
        recalcDosificacionPasoC();
      });
    }

    $('btn-guardar-dosificacion').addEventListener('click', function () {
      var resB = recalcDosificacionPasoB(false);
      var resC = recalcDosificacionPasoC();
      if (!resB.valid && !resC.valid) {
        UI.showToast('Calcula al menos el Paso B o Paso C para guardar.');
        return;
      }
      var resumen = resB.valid
        ? 'Inyección: ' + resB.mlMin.toFixed(1) + ' mL/min (' + resB.lh.toFixed(2) + ' L/h)'
        : 'Bomba al ' + resC.porcentajeTotal + '%';
      var detalle = resC.valid
        ? 'Bomba máx ' + $('dosis-bomba-max-lh').value + ' L/h · Ajuste: ' + resC.porcentajeTotal + '%'
        : 'Caudal: ' + $('dosis-caudal-ls').value + ' L/s · Dosis: ' + $('dosis-objetivo-mll').value + ' mL/L';

      Storage.addHistory(state.mode, {
        modulo: 'Dosificación',
        resumen: resumen,
        detalle: detalle
      });
      UI.showToast('Dosificación guardada en histórico.');
    });

    // Recetario
    var estadoBtns = document.querySelectorAll('[data-receta-estado]');
    for (var r = 0; r < estadoBtns.length; r++) {
      estadoBtns[r].addEventListener('click', function () {
        state.recetaEstado = this.getAttribute('data-receta-estado');
        setSegmentedActive('data-receta-estado', state.recetaEstado);
        updateRecipeUnitAddons();
        recalcRecetario();
      });
    }

    var tabBtns = document.querySelectorAll('[data-receta-tab]');
    for (var t = 0; t < tabBtns.length; t++) {
      tabBtns[t].addEventListener('click', function () {
        var tabId = this.getAttribute('data-receta-tab');
        state.recetaTab = tabId;
        for (var k = 0; k < tabBtns.length; k++) {
          var active = tabBtns[k].getAttribute('data-receta-tab') === tabId;
          tabBtns[k].classList.toggle('is-active', active);
          tabBtns[k].setAttribute('aria-selected', active ? 'true' : 'false');
        }
        var panels = ['tab-receta-base', 'tab-tengo-quimico', 'tab-rellenar-caneca'];
        for (var m = 0; m < panels.length; m++) {
          $(panels[m]).hidden = panels[m] !== tabId;
        }
      });
    }

    var rellenoBtns = document.querySelectorAll('[data-relleno-tipo]');
    for (var rt = 0; rt < rellenoBtns.length; rt++) {
      rellenoBtns[rt].addEventListener('click', function () {
        state.rellenoTipo = this.getAttribute('data-relleno-tipo');
        setSegmentedActive('data-relleno-tipo', state.rellenoTipo);
        $('receta-relleno-label').textContent = state.rellenoTipo === 'queda'
          ? 'Porcentaje que queda en la caneca'
          : 'Porcentaje gastado de la caneca';
        recalcRecetario();
      });
    }

    $('receta-guardadas').addEventListener('change', function () {
      var id = this.value;
      state.selectedRecipeId = id;
      $('btn-eliminar-receta').hidden = !id;
      if (!id) {
        $('receta-nombre').value = '';
        $('receta-quimico').value = '';
        $('receta-agua').value = '';
        recalcRecetario();
        return;
      }
      var list = Storage.getRecipes(state.mode);
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) {
          $('receta-nombre').value = list[i].nombre;
          state.recetaEstado = list[i].estado;
          setSegmentedActive('data-receta-estado', state.recetaEstado);
          updateRecipeUnitAddons();
          $('receta-quimico').value = list[i].quimico;
          $('receta-agua').value = list[i].agua;
          recalcRecetario();
          break;
        }
      }
    });

    $('btn-guardar-receta').addEventListener('click', function () {
      var nombre = $('receta-nombre').value.trim();
      var quimico = Number($('receta-quimico').value);
      var agua = Number($('receta-agua').value);
      if (!nombre || !(quimico > 0) || !(agua > 0)) {
        UI.showToast('Ingresa nombre, cantidad de químico y litros de agua.');
        return;
      }
      var saved = Storage.saveRecipe(state.mode, {
        id: state.selectedRecipeId || null,
        nombre: nombre,
        estado: state.recetaEstado,
        quimico: quimico,
        agua: agua
      });
      state.selectedRecipeId = saved.id;
      $('btn-eliminar-receta').hidden = false;
      refreshRecipesUI();
      UI.showToast('Receta "' + saved.nombre + '" guardada.');
    });

    $('btn-eliminar-receta').addEventListener('click', function () {
      if (!state.selectedRecipeId) return;
      Storage.deleteRecipe(state.mode, state.selectedRecipeId);
      state.selectedRecipeId = '';
      $('receta-nombre').value = '';
      $('receta-quimico').value = '';
      $('receta-agua').value = '';
      $('btn-eliminar-receta').hidden = true;
      refreshRecipesUI();
      recalcRecetario();
      UI.showToast('Receta eliminada.');
    });

    $('receta-quimico').addEventListener('input', recalcRecetario);
    $('receta-agua').addEventListener('input', recalcRecetario);
    $('receta-escalar-litros').addEventListener('input', recalcRecetario);
    $('receta-tengo-cantidad').addEventListener('input', recalcRecetario);
    $('receta-relleno-pct').addEventListener('input', recalcRecetario);

    // Autonomía
    var autBtns = document.querySelectorAll('[data-autonomia-mode]');
    for (var a = 0; a < autBtns.length; a++) {
      autBtns[a].addEventListener('click', function () {
        state.autonomiaMode = this.getAttribute('data-autonomia-mode');
        setSegmentedActive('data-autonomia-mode', state.autonomiaMode);
        var isPct = state.autonomiaMode === 'porcentaje';
        $('autonomia-panel-litros').hidden = isPct;
        $('autonomia-panel-pct').hidden = !isPct;
        recalcAutonomia();
      });
    }

    $('autonomia-litros').addEventListener('input', recalcAutonomia);
    $('autonomia-pct').addEventListener('input', recalcAutonomia);
    $('autonomia-capacidad').addEventListener('input', recalcAutonomia);
    $('autonomia-gasto').addEventListener('input', recalcAutonomia);

    $('btn-guardar-autonomia').addEventListener('click', function () {
      var res = recalcAutonomia();
      if (!res.valid) {
        UI.showToast('Completa nivel disponible y gasto de bomba.');
        return;
      }
      var minPad = res.minutos < 10 ? '0' + res.minutos : '' + res.minutos;
      Storage.addHistory(state.mode, {
        modulo: 'Autonomía de Tanques',
        resumen: res.horas + ' h ' + minPad + ' min · Agota: ' + res.horaExacta,
        detalle: 'Disponible: ' + res.litrosDisponibles.toFixed(1) + ' L · Gasto: ' + $('autonomia-gasto').value + ' L/h'
      });
      UI.showToast('Autonomía guardada en histórico.');
    });

    // IRCA (PTAP)
    var ircaIds = [
      'irca-turbiedad', 'irca-cloro', 'irca-color', 'irca-ph',
      'irca-hierro', 'irca-manganeso', 'irca-conductividad', 'irca-temperatura'
    ];
    for (var ir = 0; ir < ircaIds.length; ir++) {
      $(ircaIds[ir]).addEventListener('input', recalcIRCA);
    }

    $('btn-guardar-irca').addEventListener('click', function () {
      var out = recalcIRCA();
      var hasInSitu = out.datos.conductividad !== '' || out.datos.temperatura !== '';
      if (!out.res.valid && !hasInSitu) {
        UI.showToast('Ingresa al menos un parámetro antes de guardar.');
        return;
      }
      var resumen = out.res.valid
        ? 'IRCA: ' + out.res.irca.toFixed(1) + '% (' + out.res.nivelRiesgo + ')'
        : 'Controles In Situ PTAP';
      var partes = [];
      if (out.datos.turbiedad !== '') partes.push('Turb: ' + out.datos.turbiedad + ' UNT');
      if (out.datos.cloro !== '') partes.push('Cl2: ' + out.datos.cloro + ' mg/L');
      if (out.datos.ph !== '') partes.push('pH: ' + out.datos.ph);
      if (out.datos.conductividad !== '') partes.push('Cond: ' + out.datos.conductividad + ' µS/cm');
      if (out.datos.temperatura !== '') partes.push('Temp: ' + out.datos.temperatura + ' °C');

      Storage.addHistory('ptap', {
        modulo: 'IRCA / In Situ',
        resumen: resumen,
        detalle: partes.join(' · ')
      });
      UI.showToast('Registro IRCA guardado en histórico PTAP.');
    });

    // Remoción (PTAR)
    $('remocion-entrada').addEventListener('input', recalcRemocion);
    $('remocion-salida').addEventListener('input', recalcRemocion);

    $('btn-guardar-remocion').addEventListener('click', function () {
      var res = recalcRemocion();
      if (!res.valid) {
        UI.showToast('Ingresa Valor Entrada y Valor Salida válidos.');
        return;
      }
      var param = $('remocion-parametro').value.trim() || 'Parámetro';
      Storage.addHistory('ptar', {
        modulo: 'Eficiencia de Remoción',
        resumen: param + ': ' + res.remocion.toFixed(1) + '% (' + res.estado + ')',
        detalle: 'Entrada: ' + $('remocion-entrada').value + ' · Salida: ' + $('remocion-salida').value
      });
      UI.showToast('Remoción guardada en histórico PTAR.');
    });

    // Vertimiento y Proceso (PTAR)
    var vertIds = [
      'vert-imhoff', 'vert-od-bioreactor', 'vert-od-salida', 'vert-dqo',
      'vert-tds', 'vert-conductividad', 'vert-ph', 'vert-temp'
    ];
    for (var vi = 0; vi < vertIds.length; vi++) {
      $(vertIds[vi]).addEventListener('input', recalcVertimiento);
    }

    $('btn-guardar-vertimiento').addEventListener('click', function () {
      var out = recalcVertimiento();
      var datos = out.datos;
      var evalRes = out.evalRes;
      var hasTemp = datos.temperatura !== '';
      if (!evalRes.valid && !hasTemp) {
        UI.showToast('Ingresa al menos un parámetro de vertimiento.');
        return;
      }

      var resumenItems = [];
      for (var i = 0; i < evalRes.evaluados.length; i++) {
        resumenItems.push(evalRes.evaluados[i].parametro + ': ' + evalRes.evaluados[i].valor);
      }
      if (hasTemp) {
        resumenItems.push('Temp: ' + datos.temperatura + ' °C');
      }

      Storage.addHistory('ptar', {
        modulo: 'Vertimiento y Proceso',
        resumen: resumenItems.slice(0, 3).join(' · '),
        detalle: evalRes.alertas.length > 0
          ? 'Alertas: ' + evalRes.alertas.join('; ')
          : resumenItems.slice(3).join(' · ')
      });

      UI.showToast(
        evalRes.alertas.length > 0
          ? 'Guardado con alerta: ' + evalRes.alertas[0]
          : 'Control de vertimiento guardado en histórico PTAR.'
      );
    });

    // Cálculo de Concentración
    var concModeBtns = document.querySelectorAll('[data-conc-mode]');
    for (var cm = 0; cm < concModeBtns.length; cm++) {
      concModeBtns[cm].addEventListener('click', function () {
        state.concMode = this.getAttribute('data-conc-mode');
        setSegmentedActive('data-conc-mode', state.concMode);
        var isPrep = state.concMode === 'preparar';
        $('conc-panel-resultante').hidden = isPrep;
        $('conc-panel-preparar').hidden = !isPrep;
        recalcConcentracion();
      });
    }

    var concInputs = [
      'conc-res-quimico', 'conc-res-unidad', 'conc-res-pureza', 'conc-res-agua',
      'conc-obj-valor', 'conc-obj-unidad', 'conc-obj-pureza', 'conc-obj-agua'
    ];
    for (var ci = 0; ci < concInputs.length; ci++) {
      $(concInputs[ci]).addEventListener('input', recalcConcentracion);
      $(concInputs[ci]).addEventListener('change', recalcConcentracion);
    }

    $('btn-guardar-concentracion').addEventListener('click', function () {
      var res = recalcConcentracion();
      if (!res.valid) {
        UI.showToast('Completa los datos de concentración primero.');
        return;
      }
      Storage.addHistory(state.mode, {
        modulo: 'Cálculo de Concentración',
        resumen: res.resumen,
        detalle: res.detalle
      });
      UI.showToast('Cálculo de concentración guardado en histórico.');
    });

    // Históricos (Copiar y Limpiar)
    $('btn-copiar-ptap').addEventListener('click', function () { copyShiftSummary('ptap'); });
    $('btn-copiar-ptar').addEventListener('click', function () { copyShiftSummary('ptar'); });

    $('btn-limpiar-ptap').addEventListener('click', function () {
      if (Storage.getHistory('ptap').length === 0) return;
      if (window.confirm('¿Borrar todo el histórico local de PTAP?')) {
        Storage.clearHistory('ptap');
        refreshHistoryUI();
        UI.showToast('Histórico PTAP limpiado.');
      }
    });

    $('btn-limpiar-ptar').addEventListener('click', function () {
      if (Storage.getHistory('ptar').length === 0) return;
      if (window.confirm('¿Borrar todo el histórico local de PTAR?')) {
        Storage.clearHistory('ptar');
        refreshHistoryUI();
        UI.showToast('Histórico PTAR limpiado.');
      }
    });
    window.addEventListener('popstate', function () {
      if (!isMenuView(state.currentView)) {
        state.hasModuleHistory = false;
        navigateTo(getMenuViewId(), { skipHistory: true });
      }
    });
  }

  function registerCapacitorBackButton() {
    var capApp = window.Capacitor &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.App;

    if (!capApp || typeof capApp.addListener !== 'function') {
      return;
    }

    capApp.addListener('backButton', function () {
      if (!isMenuView(state.currentView)) {
        state.lastBackPressTime = 0;
        goBackToMenu();
        return;
      }

      var now = Date.now();
      if (now - state.lastBackPressTime < 2000) {
        if (typeof capApp.exitApp === 'function') {
          capApp.exitApp();
        }
        return;
      }

      state.lastBackPressTime = now;
      UI.showToast('Presiona atrás de nuevo para salir');
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {
          // Silencioso en entornos sin soporte SW
        });
      });
    }
  }

  function init() {
    var prefs = Storage.getPrefs();
    if (prefs.lastFlowLs !== '') {
      $('dosis-caudal-ls').value = prefs.lastFlowLs;
    }
    if (prefs.lastPumpMaxLh !== '') {
      $('dosis-bomba-max-lh').value = prefs.lastPumpMaxLh;
    }
    if (prefs.lastTankCapacityL !== '') {
      $('autonomia-capacidad').value = prefs.lastTankCapacityL;
    }

    bindEvents();
    setMode(prefs.mode, true);
    updateRecipeUnitAddons();
    recalcRecetario();
    registerCapacitorBackButton();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
