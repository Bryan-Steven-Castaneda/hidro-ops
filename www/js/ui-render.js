/* ==========================================================================
   HidroOps - Renderizado Reactivo de Interfaz (DOM)
   ========================================================================== */

(function (global) {
  'use strict';

  var toastTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function fmt(num, decimals) {
    if (typeof num !== 'number' || !isFinite(num)) return '0';
    return num.toFixed(decimals);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 2600);
  }

  /* ------------------------------------------------------------------------
     Aforo Volumétrico
     ------------------------------------------------------------------------ */
  function renderAforoResult(res) {
    var elLs = $('aforo-res-ls');
    var elLmin = $('aforo-res-lmin');
    var elM3h = $('aforo-res-m3h');
    if (!elLs || !elLmin || !elM3h) return;

    if (!res || !res.valid) {
      elLs.textContent = '0.00 L/s';
      elLmin.textContent = '0.00 L/min';
      elM3h.textContent = '0.00 m³/h';
      return;
    }

    elLs.textContent = fmt(res.ls, 2) + ' L/s';
    elLmin.textContent = fmt(res.lmin, 2) + ' L/min';
    elM3h.textContent = fmt(res.m3h, 2) + ' m³/h';
  }

  /* ------------------------------------------------------------------------
     Dosificación Ramificada (Pasos A, B y C)
     ------------------------------------------------------------------------ */
  function renderDosificacionPasoA(dosisMlL) {
    var el = $('dosis-paso-a-res');
    if (!el) return;
    if (dosisMlL === null || isNaN(dosisMlL)) {
      el.textContent = '0.00 mL/L';
      return;
    }
    el.textContent = fmt(dosisMlL, 2) + ' mL/L';
  }

  function renderDosificacionPasoB(res) {
    var elMlMin = $('dosis-paso-b-mlmin');
    var elLh = $('dosis-paso-b-lh');
    if (!elMlMin || !elLh) return;

    if (!res || !res.valid) {
      elMlMin.textContent = '0.0 mL/min';
      elLh.textContent = '0.00 L/h';
      return;
    }

    elMlMin.textContent = fmt(res.mlMin, 1) + ' mL/min';
    elLh.textContent = fmt(res.lh, 2) + ' L/h';
  }

  function renderDosificacionPasoC(res, perillasMode) {
    var panel1 = $('dosis-panel-1p');
    var panel2 = $('dosis-panel-2p');
    var res1p = $('dosis-res-1p');
    var nota1p = $('dosis-nota-1p');
    var total2p = $('dosis-res-2p-total');
    var combosList = $('dosis-combos-list');

    if (!panel1 || !panel2) return;

    var isTwo = String(perillasMode) === '2';
    panel1.hidden = isTwo;
    panel2.hidden = !isTwo;

 var alertaConc = $('dosis-alerta-concentracion');
    var alertaTexto = $('dosis-alerta-texto');
    if (alertaConc) {
      var excede = Boolean(res && res.valid && res.excedeCapacidad);
      alertaConc.hidden = !excede;

      if (excede && alertaTexto && res.porcentajeTotal > 100) {
        var factorExacto = res.porcentajeTotal / 100;
        var pctSubirMin = Math.ceil((factorExacto - 1) * 100);
        // Margen recomendado para que la bomba opere al ~85% sin forzarse
        var factorHolgado = res.porcentajeTotal / 85;
        var pctSubirHolgado = Math.ceil((factorHolgado - 1) * 100);

        alertaTexto.innerHTML =
          'La bomba está al <strong>' + fmt(res.porcentajeTotal, 1) + '%</strong> (supera su límite). ' +
          'Sube la concentración de la solución al menos un <strong>+' + pctSubirMin + '%</strong> ' +
          '(o aprox. <strong>+' + pctSubirHolgado + '%</strong> para que la bomba trabaje holgada al 85%).';
      }
    }

    if (!res || !res.valid) {
      res1p.textContent = '0.0 %';
      nota1p.textContent = 'Ingresa capacidad de la bomba e inyección requerida.';
      total2p.textContent = 'Porcentaje efectivo requerido: 0.0 %';
      combosList.innerHTML =
        '<div class="combo-item"><span class="combo-item__title">Sin datos</span>' +
        '<span class="combo-item__values tabular-nums">Ingresa caudal y bomba</span></div>';
      return;
    }

    res1p.textContent = fmt(res.porcentajeTotal, 1) + ' %';
    if (res.excedeCapacidad) {
      nota1p.textContent = 'Alerta: supera el 100% de la capacidad de esta bomba.';
    } else if (res.porcentajeTotal > 0 && res.porcentajeTotal < 10) {
      nota1p.textContent = 'Porcentaje bajo (< 10%): verifica estabilidad de inyección.';
    } else {
      nota1p.textContent = 'Ajuste dentro del rango operativo de la bomba.';
    }

    total2p.textContent = 'Porcentaje efectivo requerido: ' + fmt(res.porcentajeTotal, 1) + ' %';

    if (res.excedeCapacidad) {
      combosList.innerHTML =
        '<div class="combo-item"><span class="combo-item__title">Capacidad insuficiente</span>' +
        '<span class="combo-item__values">Supera 100%</span></div>';
      return;
    }

    if (res.muyBajo2Perillas || res.combinaciones.length === 0) {
      combosList.innerHTML =
        '<div class="combo-item"><span class="combo-item__title">Caudal muy bajo (&lt; 4%)</span>' +
        '<span class="combo-item__values">Requiere perillas &lt; 20%</span></div>';
      return;
    }

    var html = '';
    for (var i = 0; i < res.combinaciones.length; i++) {
      var c = res.combinaciones[i];
      html +=
        '<div class="combo-item">' +
        '<span class="combo-item__title">Opción ' + (i + 1) + '</span>' +
        '<span class="combo-item__values tabular-nums">Carrera ' + c.carrera + '% × Frec. ' + c.frecuencia + '%</span>' +
        '</div>';
    }
    combosList.innerHTML = html;
  }

  /* ------------------------------------------------------------------------
     Recetario Configurable de Canecas
     ------------------------------------------------------------------------ */
  function renderRecipesSelect(recipes, selectedId) {
    var sel = $('receta-guardadas');
    if (!sel) return;

    var html = '<option value="">-- Nueva receta --</option>';
    for (var i = 0; i < recipes.length; i++) {
      var r = recipes[i];
      var unit = r.estado === 'liquido' ? 'L' : 'kg';
      var selected = r.id === selectedId ? ' selected' : '';
      html +=
        '<option value="' + escapeHtml(r.id) + '"' + selected + '>' +
        escapeHtml(r.nombre) + ' (' + r.quimico + ' ' + unit + ' / ' + r.agua + ' L)' +
        '</option>';
    }
    sel.innerHTML = html;
  }

  function renderRecetaBase(res, estado, baseQ, baseA) {
    var elRes = $('receta-base-res');
    var elRatio = $('receta-base-ratio');
    if (!elRes || !elRatio) return;

    var unit = estado === 'liquido' ? 'L' : 'kg';
    if (baseQ > 0 && baseA > 0) {
      elRatio.textContent = 'Relación base: ' + baseQ + ' ' + unit + ' en ' + baseA + ' L de agua';
    } else {
      elRatio.textContent = 'Relación base: configura químico y agua arriba.';
    }

    if (!res || !res.valid) {
      if (baseQ > 0 && baseA > 0) {
        elRes.textContent = fmt(baseQ, 2) + ' ' + unit + ' en ' + fmt(baseA, 1) + ' L';
      } else {
        elRes.textContent = '0.00 ' + unit + ' en 0 L';
      }
      return;
    }

    elRes.textContent = fmt(res.quimico, 2) + ' ' + unit + ' en ' + fmt(res.agua, 1) + ' L';
  }

  function renderRecetaInversa(res, estado) {
    var elRes = $('receta-tengo-res');
    var elSub = $('receta-tengo-sub');
    if (!elRes || !elSub) return;

    var unit = estado === 'liquido' ? 'L' : 'kg';
    if (!res || !res.valid) {
      elRes.textContent = '0.0 L de agua';
      elSub.textContent = 'Configura la receta base e ingresa cuánto químico te queda.';
      return;
    }

    elRes.textContent = fmt(res.aguaNecesaria, 1) + ' L de agua';
    elSub.textContent = 'Para preparar ' + fmt(res.quimicoDisponible, 2) + ' ' + unit + ' con la misma concentración.';
  }

  function renderRecetaRelleno(res, estado) {
    var elQ = $('receta-relleno-quimico');
    var elA = $('receta-relleno-agua');
    if (!elQ || !elA) return;

    var unit = estado === 'liquido' ? 'L' : 'kg';
    if (!res || !res.valid) {
      elQ.textContent = '0.00 ' + unit;
      elA.textContent = '0.0 L';
      return;
    }

    elQ.textContent = fmt(res.quimicoAgregar, 2) + ' ' + unit;
    elA.textContent = fmt(res.aguaAgregar, 1) + ' L';
  }

  /* ------------------------------------------------------------------------
     Autonomía de Tanques
     ------------------------------------------------------------------------ */
  function renderAutonomia(res) {
    var elHoras = $('autonomia-horas');
    var elFin = $('autonomia-hora-fin');
    var elDisp = $('autonomia-litros-disp');
    if (!elHoras || !elFin || !elDisp) return;

    if (!res || !res.valid) {
      elHoras.textContent = '0 h 00 min';
      elFin.textContent = '--:--';
      elDisp.textContent = '0.0 L';
      return;
    }

    var minPad = res.minutos < 10 ? '0' + res.minutos : '' + res.minutos;
    elHoras.textContent = res.horas + ' h ' + minPad + ' min';
    elFin.textContent = res.horaExacta;
    elDisp.textContent = fmt(res.litrosDisponibles, 1) + ' L';
  }

  /* ------------------------------------------------------------------------
     Índice IRCA (PTAP)
     ------------------------------------------------------------------------ */
  function renderIRCA(res) {
    var elPct = $('irca-porcentaje');
    var elBadge = $('irca-semaforo-badge');
    var elDetalle = $('irca-detalle');
    var scaleItems = document.querySelectorAll('#view-irca .risk-scale__item');

    if (!elPct || !elBadge || !elDetalle) return;

    for (var i = 0; i < scaleItems.length; i++) {
      scaleItems[i].classList.remove('is-active');
    }

    if (!res || !res.valid) {
      elPct.textContent = '-- %';
      elBadge.textContent = 'Sin datos';
      elBadge.className = 'status-pill status-pill--ok';
      elDetalle.textContent = res && res.alertaConductividad
        ? 'Alerta In Situ: Conductividad > 1000 µS/cm. Ingresa un parámetro IRCA.'
        : 'Ingresa al menos un parámetro IRCA para calcular el porcentaje de riesgo.';
      return;
    }

    elPct.textContent = fmt(res.irca, 1) + ' %';
    elBadge.textContent = res.nivelRiesgo;
    elBadge.className = 'status-pill status-pill--' + res.riskKey;

    for (var j = 0; j < scaleItems.length; j++) {
      if (scaleItems[j].getAttribute('data-risk') === res.riskKey) {
        scaleItems[j].classList.add('is-active');
      }
    }

    var texto = 'Analizados (' + res.analizados.length + '): ' + res.analizados.join(', ') + '.';
    if (res.noConformes.length > 0) {
      texto += ' No conformes: ' + res.noConformes.join(', ') + '.';
    } else {
      texto += ' Todos los parámetros analizados cumplen.';
    }
    if (res.alertaConductividad) {
      texto += ' ALERTA IN SITU: Conductividad > 1000 µS/cm.';
    }
    elDetalle.textContent = texto;
  }

  /* ------------------------------------------------------------------------
     Eficiencia de Remoción (PTAR)
     ------------------------------------------------------------------------ */
  /* ------------------------------------------------------------------------
     Eficiencia de Remoción (PTAR)
     ------------------------------------------------------------------------ */
  function renderRemocion(res) {
    var elPct = $('remocion-pct');
    var elEstado = $('remocion-estado');
    var elBar = $('remocion-bar');
    var elDetalle = $('remocion-detalle');
    var resultBox = elPct ? elPct.closest('.result-box') : null;

    if (!elPct || !elEstado || !elBar || !elDetalle) return;

    // Limpiamos cualquier color anterior del recuadro
    if (resultBox) {
      resultBox.classList.remove('is-status-ok', 'is-status-medium', 'is-status-critical');
    }

    if (!res || !res.valid) {
      elPct.textContent = '-- %';
      elEstado.textContent = 'En espera';
      elEstado.className = 'status-pill status-pill--ok';
      elBar.style.width = '0%';
      elBar.className = 'progress-fill';
      elDetalle.textContent = res ? res.detalle : 'Ingresa Valor Entrada y Valor Salida.';
      return;
    }

    elPct.textContent = fmt(res.remocion, 1) + ' %';
    elEstado.textContent = res.estado;
    elEstado.className = 'status-pill status-pill--' + res.statusKey;

    // Aquí le ponemos la clase al recuadro completo para que el CSS lo pinte de ámbar o rojo
    if (resultBox && res.statusKey) {
      resultBox.classList.add('is-status-' + res.statusKey);
    }

    var clamped = Math.max(0, Math.min(100, res.remocion));
    elBar.style.width = clamped + '%';
    elBar.className = 'progress-fill progress-fill--' + res.statusKey;
    elDetalle.textContent = res.detalle;
  }
  /* ------------------------------------------------------------------------
     Vertimiento y Proceso (PTAR)
     ------------------------------------------------------------------------ */
  function renderVertimiento(res, temperatura) {
    var elResumen = $('vert-estado-resumen');
    var elBadge = $('vert-semaforo-badge');
    var elLista = $('vert-lista-estados');
    var elDetalle = $('vert-detalle');
    var scaleItems = document.querySelectorAll('#ptar-vertimiento-resultado .risk-scale__item');

    if (!elResumen || !elBadge || !elLista || !elDetalle) return;

    for (var i = 0; i < scaleItems.length; i++) {
      scaleItems[i].classList.remove('is-active');
    }

    var items = res && res.evaluados ? res.evaluados.slice() : [];
    var tempRaw = temperatura !== undefined && temperatura !== null ? String(temperatura).trim() : '';
    var tempNum = tempRaw === '' ? NaN : Number(tempRaw.replace(',', '.'));
    if (!isNaN(tempNum) && isFinite(tempNum)) {
      items.push({
        parametro: 'Temperatura',
        valor: tempNum + ' °C',
        statusKey: 'ok',
        mensaje: 'Registrado'
      });
    }

    if (items.length === 0) {
      elResumen.textContent = '--';
      elBadge.textContent = 'Sin datos';
      elBadge.className = 'status-pill status-pill--ok';
      elLista.innerHTML = '';
      elDetalle.textContent = 'Ingresa al menos un parámetro de vertimiento o proceso para evaluar su estado en tiempo real.';
      return;
    }

    var statusLabels = {
      ok: 'Óptimo',
      medium: 'Aceptable',
      critical: 'Alerta'
    };

    var generalKey = (res && res.estadoGeneral) || 'ok';
    var generalLabel = statusLabels[generalKey] || 'Óptimo';
    var alertas = res && res.alertas ? res.alertas : [];

    elResumen.textContent = alertas.length > 0
      ? generalLabel + ' (' + alertas.length + (alertas.length === 1 ? ' aviso)' : ' avisos)')
      : generalLabel;
    elBadge.textContent = generalLabel;
    elBadge.className = 'status-pill status-pill--' + generalKey;

    for (var j = 0; j < scaleItems.length; j++) {
      if (scaleItems[j].getAttribute('data-risk') === generalKey) {
        scaleItems[j].classList.add('is-active');
      }
    }

    var html = '';
    for (var k = 0; k < items.length; k++) {
      var item = items[k];
      var key = item.statusKey || 'ok';
      var pillText = statusLabels[key] || 'Óptimo';
      html +=
        '<div class="list-item">' +
        '<div class="list-item__head">' +
        '<span class="list-item__title">' + escapeHtml(item.parametro) + ' · <span class="tabular-nums">' + escapeHtml(item.valor) + '</span></span>' +
        '<span class="status-pill status-pill--' + escapeHtml(key) + '">' + escapeHtml(pillText) + '</span>' +
        '</div>' +
        '<div class="list-item__meta">' + escapeHtml(item.mensaje) + '</div>' +
        '</div>';
    }
    elLista.innerHTML = html;

    if (alertas.length > 0) {
      elDetalle.textContent = 'Alertas activas: ' + alertas.join(' · ') + '.';
    } else {
      elDetalle.textContent = 'Parámetros evaluados (' + items.length + ') dentro de condiciones operativas esperadas.';
    }
  }

  /* ------------------------------------------------------------------------
     Históricos Locales (PTAP / PTAR)
     ------------------------------------------------------------------------ */
  function renderHistoryList(mode, list) {
    var containerId = mode === 'ptar' ? 'historico-ptar-list' : 'historico-ptap-list';
    var container = $(containerId);
    if (!container) return;

    if (!list || list.length === 0) {
      var label = mode === 'ptar' ? 'PTAR' : 'PTAP';
      container.innerHTML =
        '<div class="empty-state">Aún no hay registros guardados en ' + label +
        '. Guarda un cálculo desde cualquier módulo.</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      html +=
        '<div class="list-item">' +
        '<div class="list-item__head">' +
        '<span class="list-item__title">' + escapeHtml(item.modulo) + '</span>' +
        '<span class="list-item__meta tabular-nums">' + escapeHtml(item.fechaHora) + '</span>' +
        '</div>' +
        '<div class="list-item__body">' + escapeHtml(item.resumen) + '</div>' +
        (item.detalle ? '<div class="list-item__meta" style="margin-top:4px;">' + escapeHtml(item.detalle) + '</div>' : '') +
        '<div class="list-item__actions">' +
        '<button type="button" class="btn btn--secondary btn--sm" data-delete-history="' + escapeHtml(item.id) + '" data-history-mode="' + mode + '">Eliminar</button>' +
        '</div>' +
        '</div>';
    }
    container.innerHTML = html;
  }

  function formatHistorySummaryText(mode, list) {
    var titulo = mode === 'ptar' ? 'RESUMEN DE TURNO - PTAR (HidroOps)' : 'RESUMEN DE TURNO - PTAP (HidroOps)';
    if (!list || list.length === 0) {
      return titulo + '\nSin registros guardados.';
    }

    var lines = [titulo, '--------------------------------'];
    var maxItems = Math.min(list.length, 25);
    for (var i = 0; i < maxItems; i++) {
      var item = list[i];
      lines.push('[' + item.fechaHora + '] ' + item.modulo + ': ' + item.resumen);
      if (item.detalle) {
        lines.push('   ' + item.detalle);
      }
    }
    return lines.join('\n');
  }

  global.HidroUI = {
    showToast: showToast,
    renderAforoResult: renderAforoResult,
    renderDosificacionPasoA: renderDosificacionPasoA,
    renderDosificacionPasoB: renderDosificacionPasoB,
    renderDosificacionPasoC: renderDosificacionPasoC,
    renderRecipesSelect: renderRecipesSelect,
    renderRecetaBase: renderRecetaBase,
    renderRecetaInversa: renderRecetaInversa,
    renderRecetaRelleno: renderRecetaRelleno,
    renderAutonomia: renderAutonomia,
    renderIRCA: renderIRCA,
    renderRemocion: renderRemocion,
    renderVertimiento: renderVertimiento,
    renderHistoryList: renderHistoryList,
    formatHistorySummaryText: formatHistorySummaryText
  };
})(window);
