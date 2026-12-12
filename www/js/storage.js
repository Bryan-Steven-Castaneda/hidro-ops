/* ==========================================================================
   HidroOps - Almacenamiento Local Persistente (localStorage)
   Maneja recetas, histórico de turno (PTAP/PTAR) y últimos valores usados
   ========================================================================== */

(function (global) {
  'use strict';

  var KEYS = {
    recipes: {
      ptap: 'hidroops_recipes_ptap_v1',
      ptar: 'hidroops_recipes_ptar_v1'
    },
    history: {
      ptap: 'hidroops_history_ptap_v1',
      ptar: 'hidroops_history_ptar_v1'
    },
    prefs: 'hidroops_prefs_v1'
  };

  var MAX_HISTORY_ITEMS = 120;

  function normalizeMode(mode) {
    return mode === 'ptar' ? 'ptar' : 'ptap';
  }

  function readJSON(key, fallback) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
  }

  function formatTimestamp(date) {
    var d = date || new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var fecha = pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    var hora = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return {
      iso: d.toISOString(),
      fecha: fecha,
      hora: hora,
      fechaHora: fecha + ' ' + hora
    };
  }

  /* ------------------------------------------------------------------------
     Recetas de Canecas (separadas por PTAP y PTAR)
     ------------------------------------------------------------------------ */
  function getRecipes(mode) {
    var m = normalizeMode(mode);
    var list = readJSON(KEYS.recipes[m], []);
    return Array.isArray(list) ? list : [];
  }

  function saveRecipe(mode, recipe) {
    var m = normalizeMode(mode);
    var list = getRecipes(m);
    var now = formatTimestamp();
    var id = recipe.id || generateId('rec');

    var record = {
      id: id,
      nombre: String(recipe.nombre || '').trim(),
      estado: recipe.estado === 'liquido' ? 'liquido' : 'solido',
      quimico: Number(recipe.quimico) || 0,
      agua: Number(recipe.agua) || 0,
      updatedAt: now.fechaHora
    };

    var existingIndex = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        existingIndex = i;
        break;
      }
    }

    if (existingIndex >= 0) {
      list[existingIndex] = record;
    } else {
      list.unshift(record);
    }

    writeJSON(KEYS.recipes[m], list);
    return record;
  }

  function deleteRecipe(mode, id) {
    var m = normalizeMode(mode);
    var list = getRecipes(m);
    var filtered = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) {
        filtered.push(list[i]);
      }
    }
    writeJSON(KEYS.recipes[m], filtered);
    return filtered;
  }

  /* ------------------------------------------------------------------------
     Histórico Local de Turno (separado por PTAP y PTAR)
     ------------------------------------------------------------------------ */
  function getHistory(mode) {
    var m = normalizeMode(mode);
    var list = readJSON(KEYS.history[m], []);
    return Array.isArray(list) ? list : [];
  }

  function addHistory(mode, entry) {
    var m = normalizeMode(mode);
    var list = getHistory(m);
    var stamp = formatTimestamp();

    var record = {
      id: generateId('his'),
      modulo: String(entry.modulo || 'Registro'),
      resumen: String(entry.resumen || ''),
      detalle: String(entry.detalle || ''),
      fecha: stamp.fecha,
      hora: stamp.hora,
      fechaHora: stamp.fechaHora,
      iso: stamp.iso
    };

    list.unshift(record);
    if (list.length > MAX_HISTORY_ITEMS) {
      list = list.slice(0, MAX_HISTORY_ITEMS);
    }

    writeJSON(KEYS.history[m], list);
    return record;
  }

  function deleteHistoryItem(mode, id) {
    var m = normalizeMode(mode);
    var list = getHistory(m);
    var filtered = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) {
        filtered.push(list[i]);
      }
    }
    writeJSON(KEYS.history[m], filtered);
    return filtered;
  }

  function clearHistory(mode) {
    var m = normalizeMode(mode);
    writeJSON(KEYS.history[m], []);
    return [];
  }

  /* ------------------------------------------------------------------------
     Últimos Valores Operativos (caudal, capacidad de bomba, modo activo)
     ------------------------------------------------------------------------ */
  function getPrefs() {
    var defaults = {
      mode: 'ptap',
      lastFlowLs: '',
      lastPumpMaxLh: '',
      lastTankCapacityL: ''
    };
    var stored = readJSON(KEYS.prefs, {});
    if (!stored || typeof stored !== 'object') return defaults;

    return {
      mode: stored.mode === 'ptar' ? 'ptar' : 'ptap',
      lastFlowLs: stored.lastFlowLs !== undefined ? stored.lastFlowLs : '',
      lastPumpMaxLh: stored.lastPumpMaxLh !== undefined ? stored.lastPumpMaxLh : '',
      lastTankCapacityL: stored.lastTankCapacityL !== undefined ? stored.lastTankCapacityL : ''
    };
  }

  function savePrefs(partial) {
    var current = getPrefs();
    if (partial && typeof partial === 'object') {
      if (partial.mode !== undefined) {
        current.mode = normalizeMode(partial.mode);
      }
      if (partial.lastFlowLs !== undefined) {
        current.lastFlowLs = partial.lastFlowLs;
      }
      if (partial.lastPumpMaxLh !== undefined) {
        current.lastPumpMaxLh = partial.lastPumpMaxLh;
      }
      if (partial.lastTankCapacityL !== undefined) {
        current.lastTankCapacityL = partial.lastTankCapacityL;
      }
    }
    writeJSON(KEYS.prefs, current);
    return current;
  }

  global.HidroStorage = {
    getRecipes: getRecipes,
    saveRecipe: saveRecipe,
    deleteRecipe: deleteRecipe,
    getHistory: getHistory,
    addHistory: addHistory,
    deleteHistoryItem: deleteHistoryItem,
    clearHistory: clearHistory,
    getPrefs: getPrefs,
    savePrefs: savePrefs
  };
})(window);
