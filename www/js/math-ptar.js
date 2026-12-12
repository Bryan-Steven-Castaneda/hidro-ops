/* ==========================================================================
   HidroOps - Cálculos y Evaluaciones PTAR (Agua Residual)
   ========================================================================== */

(function (global) {
  'use strict';

  function toNum(val) {
    if (val === null || val === undefined || val === '') return NaN;
    return Number(val);
  }

  function roundTo(val, decimals) {
    var factor = Math.pow(10, decimals);
    return Math.round(val * factor) / factor;
  }

  /* ------------------------------------------------------------------------
     1. Eficiencia de Remoción (%)
     ------------------------------------------------------------------------ */
  function calcRemocion(entrada, salida) {
    var ent = toNum(entrada);
    var sal = toNum(salida);

    if (isNaN(ent) || isNaN(sal) || !isFinite(ent) || !isFinite(sal) || ent <= 0 || sal < 0) {
      return {
        valid: false,
        remocion: null,
        estado: 'En espera',
        statusKey: 'ok',
        detalle: 'Ingresa Valor Entrada (> 0) y Valor Salida para calcular la eficiencia.'
      };
    }

    var remocion = roundTo(((ent - sal) / ent) * 100, 1);
    var estado = 'Óptimo';
    var statusKey = 'ok';
    var detalle = 'Eficiencia óptima (≥ 85%).';

    if (remocion >= 85) {
      estado = 'Óptimo';
      statusKey = 'ok';
      detalle = 'Eficiencia óptima (≥ 85%). Proceso estable.';
    } else if (remocion >= 70) {
      estado = 'Aceptable';
      statusKey = 'medium';
      detalle = 'Eficiencia aceptable (70% – 84%). Mantener seguimiento.';
    } else {
      estado = 'Bajo';
      statusKey = 'critical';
      detalle = 'Eficiencia baja (< 70%). Revisar operación del sistema.';
    }

    return {
      valid: true,
      remocion: remocion,
      estado: estado,
      statusKey: statusKey,
      detalle: detalle
    };
  }

  /* ------------------------------------------------------------------------
     2. Evaluación de Vertimiento y Proceso
     ------------------------------------------------------------------------ */
  function evaluarVertimiento(datos) {
    var d = datos || {};
    var evaluados = [];
    var alertas = [];

    // Cono Imhoff (SSED mL/L)
    var ssed = toNum(d.ssed);
    if (!isNaN(ssed) && isFinite(ssed) && ssed >= 0) {
      var ssedOk = ssed <= 10;
      evaluados.push({
        parametro: 'Cono Imhoff (SSED)',
        valor: ssed + ' mL/L',
        statusKey: ssedOk ? 'ok' : 'medium',
        mensaje: ssedOk ? 'Sedimentables bajos (≤ 10 mL/L)' : 'Sólidos sedimentables elevados (> 10 mL/L)'
      });
      if (!ssedOk) alertas.push('SSED elevado (' + ssed + ' mL/L)');
    }

    // OD Bioreactor (óptimo 2.0 a 4.0 mg/L, alerta anóxica si < 1.5 mg/L)
    var odBio = toNum(d.odBioreactor);
    if (!isNaN(odBio) && isFinite(odBio) && odBio >= 0) {
      var bioKey = 'ok';
      var bioMsg = 'Óptimo (2.0 – 4.0 mg/L)';
      if (odBio < 1.5) {
        bioKey = 'critical';
        bioMsg = 'Alerta anóxica (< 1.5 mg/L): aumentar aireación';
        alertas.push('OD Bioreactor en condición anóxica (' + odBio + ' mg/L)');
      } else if (odBio < 2.0 || odBio > 4.0) {
        bioKey = 'medium';
        bioMsg = 'Fuera de rango óptimo (2.0 – 4.0 mg/L)';
      }
      evaluados.push({
        parametro: 'OD Bioreactor',
        valor: odBio + ' mg/L',
        statusKey: bioKey,
        mensaje: bioMsg
      });
    }

    // OD Salida (óptimo >= 4.0 mg/L)
    var odSal = toNum(d.odSalida);
    if (!isNaN(odSal) && isFinite(odSal) && odSal >= 0) {
      var salKey = odSal >= 4.0 ? 'ok' : (odSal < 2.0 ? 'critical' : 'medium');
      var salMsg = odSal >= 4.0 ? 'Óptimo (≥ 4.0 mg/L)' : 'Bajo (< 4.0 mg/L)';
      evaluados.push({
        parametro: 'OD Salida',
        valor: odSal + ' mg/L',
        statusKey: salKey,
        mensaje: salMsg
      });
      if (odSal < 4.0) alertas.push('OD Salida bajo (' + odSal + ' mg/L)');
    }

    // pH (6.0 - 9.0)
    var ph = toNum(d.ph);
    if (!isNaN(ph) && isFinite(ph) && ph >= 0) {
      var phOk = ph >= 6.0 && ph <= 9.0;
      evaluados.push({
        parametro: 'pH',
        valor: String(ph),
        statusKey: phOk ? 'ok' : 'critical',
        mensaje: phOk ? 'En rango (6.0 – 9.0)' : 'Fuera de rango permitido (6.0 – 9.0)'
      });
      if (!phOk) alertas.push('pH fuera de rango (' + ph + ')');
    }

    // DQO salida (mg/L)
    var dqo = toNum(d.dqo);
    if (!isNaN(dqo) && isFinite(dqo) && dqo >= 0) {
      evaluados.push({
        parametro: 'DQO Salida',
        valor: dqo + ' mg/L',
        statusKey: 'ok',
        mensaje: 'Registrado'
      });
    }

    // TDS (mg/L)
    var tds = toNum(d.tds);
    if (!isNaN(tds) && isFinite(tds) && tds >= 0) {
      evaluados.push({
        parametro: 'TDS',
        valor: tds + ' mg/L',
        statusKey: 'ok',
        mensaje: 'Registrado'
      });
    }

    // Conductividad (µS/cm)
    var cond = toNum(d.conductividad);
    if (!isNaN(cond) && isFinite(cond) && cond >= 0) {
      evaluados.push({
        parametro: 'Conductividad',
        valor: cond + ' µS/cm',
        statusKey: 'ok',
        mensaje: 'Registrado'
      });
    }

    var estadoGeneral = 'ok';
    for (var i = 0; i < evaluados.length; i++) {
      if (evaluados[i].statusKey === 'critical') {
        estadoGeneral = 'critical';
        break;
      }
      if (evaluados[i].statusKey === 'medium') {
        estadoGeneral = 'medium';
      }
    }

    return {
      valid: evaluados.length > 0,
      evaluados: evaluados,
      alertas: alertas,
      estadoGeneral: estadoGeneral
    };
  }

  global.HidroMathPTAR = {
    calcRemocion: calcRemocion,
    evaluarVertimiento: evaluarVertimiento
  };
})(window);
