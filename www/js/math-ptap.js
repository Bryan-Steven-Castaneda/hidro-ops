/* ==========================================================================
   HidroOps - Cálculos Matemáticos PTAP y Compartidos
   ========================================================================== */

(function (global) {
  'use strict';

  function isValidPositive(n) {
    return typeof n === 'number' && isFinite(n) && n > 0;
  }

  function isValidNonNegative(n) {
    return typeof n === 'number' && isFinite(n) && n >= 0;
  }

  function roundTo(val, decimals) {
    var factor = Math.pow(10, decimals);
    return Math.round(val * factor) / factor;
  }

  function toNum(val) {
    if (val === null || val === undefined || val === '') return NaN;
    return Number(val);
  }

  /* ------------------------------------------------------------------------
     1. Aforo Volumétrico
     ------------------------------------------------------------------------ */
  function calcAforo(cantidad, unidad, segundos) {
    var cant = toNum(cantidad);
    var seg = toNum(segundos);

    if (!isValidPositive(cant) || !isValidPositive(seg)) {
      return { valid: false, litros: 0, ls: 0, lmin: 0, m3h: 0 };
    }

    var litros = unidad === 'mL' ? cant / 1000 : cant;
    var ls = litros / seg;
    var lmin = ls * 60;
    var m3h = ls * 3.6;

    return {
      valid: true,
      litros: litros,
      ls: ls,
      lmin: lmin,
      m3h: m3h
    };
  }

  /* ------------------------------------------------------------------------
     2. Dosificación Paso A: Estandarización a 1000 mL (1 L)
     ------------------------------------------------------------------------ */
  function calcEstandar1000(volMuestraMl, quimicoMl) {
    var muestra = toNum(volMuestraMl);
    var quimico = toNum(quimicoMl);

    if (!isValidPositive(muestra) || !isValidNonNegative(quimico)) {
      return null;
    }

    return (quimico * 1000) / muestra;
  }

  /* ------------------------------------------------------------------------
     3. Dosificación Paso B: Caudal de Inyección
     ------------------------------------------------------------------------ */
  function calcInyeccion(caudalLs, mlPorLitro) {
    var q = toNum(caudalLs);
    var dosis = toNum(mlPorLitro);

    if (!isValidPositive(q) || !isValidNonNegative(dosis)) {
      return { valid: false, mlMin: 0, lh: 0 };
    }

    var mlMin = q * 60 * dosis;
    var lh = (q * dosis * 3600) / 1000;

    return {
      valid: true,
      mlMin: mlMin,
      lh: lh
    };
  }

  /* ------------------------------------------------------------------------
     4. Dosificación Paso C: Perillas de Bomba Dosificadora (1 o 2 perillas)
     ------------------------------------------------------------------------ */
  function calcPerillas(lhRequerido, lhMaxBomba) {
    var req = toNum(lhRequerido);
    var max = toNum(lhMaxBomba);

    if (!isValidNonNegative(req) || !isValidPositive(max)) {
      return {
        valid: false,
        porcentajeTotal: 0,
        excedeCapacidad: false,
        muyBajo2Perillas: false,
        combinaciones: []
      };
    }

    var porcentajeTotal = (req / max) * 100;
    var excede = porcentajeTotal > 100;
    var muyBajo2Perillas = porcentajeTotal > 0 && porcentajeTotal < 4;
    var combinaciones = [];

    if (porcentajeTotal >= 4 && porcentajeTotal <= 100) {
      // Buscamos pares { carrera, frecuencia } con ambos entre 20 y 100
      // tal que (carrera * frecuencia) / 100 == porcentajeTotal
      var productoObjetivo = porcentajeTotal * 100;
      var candidatos = [];
      var c;

      // Primero evaluamos valores enteros de carrera de 20 a 100
      for (c = 20; c <= 100; c++) {
        var f = productoObjetivo / c;
        if (f >= 20 && f <= 100) {
          candidatos.push({
            carrera: c,
            frecuencia: roundTo(f, 1),
            diff: Math.abs(c - f)
          });
        }
      }

      if (candidatos.length > 0) {
        // 1) Combinación más equilibrada (menor diferencia entre carrera y frecuencia)
        var mejorEquilibrada = candidatos[0];
        for (var i = 1; i < candidatos.length; i++) {
          if (candidatos[i].diff < mejorEquilibrada.diff) {
            mejorEquilibrada = candidatos[i];
          }
        }

        // 2) Combinación con carrera más alta (preferiblemente múltiplo de 5 o 10)
        var altaCarrera = candidatos[candidatos.length - 1];
        for (var j = candidatos.length - 1; j >= 0; j--) {
          if (candidatos[j].carrera % 5 === 0 && candidatos[j].carrera !== mejorEquilibrada.carrera) {
            altaCarrera = candidatos[j];
            break;
          }
        }

        // 3) Combinación con frecuencia más alta (carrera menor, múltiplo de 5 si existe)
        var bajaCarrera = candidatos[0];
        for (var k = 0; k < candidatos.length; k++) {
          if (
            candidatos[k].carrera % 5 === 0 &&
            candidatos[k].carrera !== mejorEquilibrada.carrera &&
            candidatos[k].carrera !== altaCarrera.carrera
          ) {
            bajaCarrera = candidatos[k];
            break;
          }
        }

        var elegidos = [mejorEquilibrada, altaCarrera, bajaCarrera];
        var vistos = {};
        for (var m = 0; m < elegidos.length; m++) {
          var par = elegidos[m];
          var clave = par.carrera + 'x' + par.frecuencia;
          if (!vistos[clave]) {
            vistos[clave] = true;
            combinaciones.push({
              carrera: par.carrera,
              frecuencia: par.frecuencia
            });
          }
        }

        // Si por coincidencia quedaron menos de 3, rellenar con otros candidatos distintos
        for (var n = 0; n < candidatos.length && combinaciones.length < 3; n++) {
          var extra = candidatos[n];
          var claveExtra = extra.carrera + 'x' + extra.frecuencia;
          if (!vistos[claveExtra]) {
            vistos[claveExtra] = true;
            combinaciones.push({
              carrera: extra.carrera,
              frecuencia: extra.frecuencia
            });
          }
        }
      }
    }

    return {
      valid: true,
      porcentajeTotal: roundTo(porcentajeTotal, 1),
      excedeCapacidad: excede,
      muyBajo2Perillas: muyBajo2Perillas,
      combinaciones: combinaciones
    };
  }

  /* ------------------------------------------------------------------------
     5. Recetario de Canecas
     ------------------------------------------------------------------------ */
  function calcEscalarReceta(quimicoReceta, aguaReceta, aguaDeseada) {
    var q = toNum(quimicoReceta);
    var a = toNum(aguaReceta);
    var targetA = toNum(aguaDeseada);

    if (!isValidPositive(q) || !isValidPositive(a) || !isValidPositive(targetA)) {
      return { valid: false, quimico: 0, agua: 0 };
    }

    return {
      valid: true,
      quimico: q * (targetA / a),
      agua: targetA
    };
  }

  function calcRecetaInversa(quimicoReceta, aguaReceta, quimicoDisponible) {
    var q = toNum(quimicoReceta);
    var a = toNum(aguaReceta);
    var qDisp = toNum(quimicoDisponible);

    if (!isValidPositive(q) || !isValidPositive(a) || !isValidNonNegative(qDisp)) {
      return { valid: false, quimicoDisponible: 0, aguaNecesaria: 0 };
    }

    var aguaNecesaria = qDisp * (a / q);
    return {
      valid: true,
      quimicoDisponible: qDisp,
      aguaNecesaria: aguaNecesaria
    };
  }

  function calcRellenoCaneca(quimicoReceta, aguaReceta, porcentajeGastado) {
    var q = toNum(quimicoReceta);
    var a = toNum(aguaReceta);
    var pct = toNum(porcentajeGastado);

    if (!isValidPositive(q) || !isValidPositive(a) || !isValidNonNegative(pct) || pct > 100) {
      return { valid: false, porcentajeGastado: 0, quimicoAgregar: 0, aguaAgregar: 0 };
    }

    var factor = pct / 100;
    return {
      valid: true,
      porcentajeGastado: pct,
      quimicoAgregar: q * factor,
      aguaAgregar: a * factor
    };
  }

  /* ------------------------------------------------------------------------
     6. Autonomía de Tanques
     ------------------------------------------------------------------------ */
  function calcAutonomia(nivelValor, modoPorcentaje, capacidadTotal, gastoLh) {
    var nivel = toNum(nivelValor);
    var cap = toNum(capacidadTotal);
    var gasto = toNum(gastoLh);

    if (!isValidNonNegative(nivel) || !isValidPositive(gasto)) {
      return {
        valid: false,
        litrosDisponibles: 0,
        horasTotales: 0,
        horas: 0,
        minutos: 0,
        horaExacta: '--:--'
      };
    }

    var litrosDisponibles;
    if (modoPorcentaje) {
      if (!isValidPositive(cap) || nivel > 100) {
        return {
          valid: false,
          litrosDisponibles: 0,
          horasTotales: 0,
          horas: 0,
          minutos: 0,
          horaExacta: '--:--'
        };
      }
      litrosDisponibles = cap * (nivel / 100);
    } else {
      litrosDisponibles = nivel;
    }

    var horasTotales = litrosDisponibles / gasto;
    var horas = Math.floor(horasTotales);
    var minutos = Math.round((horasTotales - horas) * 60);

    if (minutos === 60) {
      horas += 1;
      minutos = 0;
    }

    var ahora = new Date();
    var fin = new Date(ahora.getTime() + horasTotales * 3600 * 1000);
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var horaStr = pad(fin.getHours()) + ':' + pad(fin.getMinutes());

    var esMismoDia =
      fin.getDate() === ahora.getDate() &&
      fin.getMonth() === ahora.getMonth() &&
      fin.getFullYear() === ahora.getFullYear();

    var diaTexto = esMismoDia
      ? 'Hoy'
      : pad(fin.getDate()) + '/' + pad(fin.getMonth() + 1);

    return {
      valid: true,
      litrosDisponibles: litrosDisponibles,
      horasTotales: horasTotales,
      horas: horas,
      minutos: minutos,
      horaExacta: diaTexto + ' ' + horaStr
    };
  }

  /* ------------------------------------------------------------------------
     7. Índice IRCA (Resolución 2115 de Colombia) + Alerta In Situ
     ------------------------------------------------------------------------ */
  function calcIRCA(datos) {
    var d = datos || {};
    var criterios = [
      {
        key: 'turbiedad',
        nombre: 'Turbiedad',
        puntos: 15,
        noConforme: function (v) { return v > 2; }
      },
      {
        key: 'cloro',
        nombre: 'Cloro Libre',
        puntos: 15,
        noConforme: function (v) { return v < 0.3 || v > 2.0; }
      },
      {
        key: 'color',
        nombre: 'Color Aparente',
        puntos: 6,
        noConforme: function (v) { return v > 15; }
      },
      {
        key: 'ph',
        nombre: 'pH',
        puntos: 1.5,
        noConforme: function (v) { return v < 6.5 || v > 9.0; }
      },
      {
        key: 'hierro',
        nombre: 'Hierro Total',
        puntos: 1.5,
        noConforme: function (v) { return v > 0.3; }
      },
      {
        key: 'manganeso',
        nombre: 'Manganeso',
        puntos: 1,
        noConforme: function (v) { return v > 0.1; }
      }
    ];

    var sumaAnalizados = 0;
    var sumaNoConformes = 0;
    var analizados = [];
    var noConformes = [];

    for (var i = 0; i < criterios.length; i++) {
      var c = criterios[i];
      var val = toNum(d[c.key]);
      if (!isNaN(val) && isFinite(val)) {
        sumaAnalizados += c.puntos;
        analizados.push(c.nombre);
        if (c.noConforme(val)) {
          sumaNoConformes += c.puntos;
          noConformes.push(c.nombre);
        }
      }
    }

    var conductividad = toNum(d.conductividad);
    var alertaConductividad = !isNaN(conductividad) && isFinite(conductividad) && conductividad > 1000;

    if (sumaAnalizados === 0) {
      return {
        valid: false,
        irca: null,
        nivelRiesgo: 'Sin datos',
        riskKey: 'ok',
        analizados: [],
        noConformes: [],
        alertaConductividad: alertaConductividad
      };
    }

    var irca = roundTo((sumaNoConformes / sumaAnalizados) * 100, 1);
    var nivelRiesgo = 'Sin riesgo';
    var riskKey = 'ok';

    if (irca <= 5) {
      nivelRiesgo = 'Sin riesgo';
      riskKey = 'ok';
    } else if (irca <= 14) {
      nivelRiesgo = 'Bajo';
      riskKey = 'low';
    } else if (irca <= 35) {
      nivelRiesgo = 'Medio';
      riskKey = 'medium';
    } else if (irca <= 80) {
      nivelRiesgo = 'Alto';
      riskKey = 'high';
    } else {
      nivelRiesgo = 'Inviable sanitariamente';
      riskKey = 'critical';
    }

    return {
      valid: true,
      irca: irca,
      nivelRiesgo: nivelRiesgo,
      riskKey: riskKey,
      analizados: analizados,
      noConformes: noConformes,
      alertaConductividad: alertaConductividad
    };
  }

  global.HidroMathPTAP = {
    calcAforo: calcAforo,
    calcEstandar1000: calcEstandar1000,
    calcInyeccion: calcInyeccion,
    calcPerillas: calcPerillas,
    calcEscalarReceta: calcEscalarReceta,
    calcRecetaInversa: calcRecetaInversa,
    calcRellenoCaneca: calcRellenoCaneca,
    calcAutonomia: calcAutonomia,
    calcIRCA: calcIRCA
  };
})(window);
