/* What Claire can do on the Cislunar Model Explorer. These use the page's own
 * controls and functions, so what she reports is what is on the screen. */
(() => {
  const { $, PH, st, TR, G, ROWS, MODEL_IDS } = Explorer;
  const X = Explorer, NM = G.models.length;
  const INFO = JSON.parse($('minfo').textContent);
  const num = (v, d = 6) => Number.isFinite(v) ? +v.toFixed(d) : null;
  const sig = (v, d = 2) => Number.isFinite(v) ? +v.toPrecision(d) : null;
  const err = lg => sig(10 ** lg);
  const soiAltitude = PH.SOI * PH.L - PH.RM * PH.L;

  function fire(el, value) {          // set a control as a person would
    if (el.type === 'checkbox') el.checked = value; else el.value = String(value);
    el.dispatchEvent(new Event(el.type === 'range' ? 'input' : 'change', { bubbles: true }));
  }

  const look = id => $(id).scrollIntoView({ block: 'center' });   // bring the result into view

  /* ---- epoch: the maps exist for every second day of 2026 ---- */
  const day0 = Date.UTC(2026, 0, 1) / 864e5;
  function setDate(text) {
    const m = /^(\d{4}-\d{2}-\d{2})(T.*)?$/.exec(text), day = m ? Date.parse(m[1] + 'T00:00Z') / 864e5 - day0 : NaN;
    if (!(day >= 0 && day < 365) || new Date((day + day0) * 864e5).toISOString().slice(0, 10) !== m[1]) throw new Error('The date must be in 2026, such as 2026-03-01.');
    if (st.playing) $('play').click();
    X.setEpoch(Math.min(ROWS.length - 1, Math.floor(day / 2)));
  }
  function epochOut() {
    const E = X.epoch();
    return { date: ROWS[st.e].epoch, time: '00:00 TDB', earth_moon_km: Math.round(E.dist), moon_true_anomaly_deg: num(E.trueAnomaly, 1),
      sun_phase_deg: num(E.sunPhase, 1), sun_elevation_deg: num(E.sunElev, 2) };
  }

  /* ---- map ---- */
  function shares() {
    const a = X.decode(st.e), out = {};
    G.models.forEach((m, k) => {
      const n = [0, 0], ok = [0, 0];
      for (let i = 0; i < G.nr; i++) { const o = X.altOf(i) < soiAltitude ? 0 : 1; for (let j = 0; j < G.na; j++) { const v = X.val(a, k, i, j); if (Number.isNaN(v)) continue; n[o]++; if (v < st.lt) ok[o]++; } }
      out[m] = { inside_soi_percent: Math.round(100 * ok[0] / n[0]), outside_percent: Math.round(100 * ok[1] / n[1]) };
    });
    return out;
  }
  const pointOut = () => ({ altitude_km: Math.round(X.altOf(st.sel.i)), angle_deg: num((st.sel.j + 0.5) * 360 / G.na, 1), inside_lunar_soi: X.altOf(st.sel.i) < soiAltitude });
  function pickPoint({ altitude_km, angle_deg }) {
    if (altitude_km !== undefined) {
      const f = (Math.log10(altitude_km) - G.log_alt_min) / (G.log_alt_max - G.log_alt_min);
      if (!(f >= 0 && f <= 1)) throw new Error(`"altitude_km" must be between 10 and ${Math.floor(10 ** G.log_alt_max)}.`);
      st.sel.i = Math.min(G.nr - 1, Math.floor(f * G.nr));
    }
    if (angle_deg !== undefined) st.sel.j = Math.min(G.na - 1, Math.floor((((angle_deg % 360) + 360) % 360) / 360 * G.na));
  }
  const setTolerance = t => fire($('tol'), Math.log10(t));
  const mapOut = () => ({ epoch: epochOut(), tolerance: sig(10 ** st.lt, 3), map_shows: st.view });

  /* ---- trajectories ---- */
  const presets = { lunar_orbit_100km: 'llo', dro_70000km: 'dro', rest_at_L1: 'l1', rest_at_L2: 'l2' };
  const starts = { same_point: 'frame', nearest_primary: 'primary' };
  function startOut() {
    const { q, w } = TR.ic;
    return { state0: [q[0], q[1], 0, w[0], w[1], 0], velocity_km_s: [num(w[0] * PH.VU, 4), num(w[1] * PH.VU, 4)], jacobi_constant: num(PH.jacobi(q, w), 7),
      from_moon_km: Math.round(Math.hypot(q[0] - 1 + PH.MU, q[1]) * PH.L), other_models_start_from: Object.keys(starts).find(k => starts[k] === $('anchor').value) };
  }
  const units = { mu: PH.MU, length_unit_km: PH.L, time_unit_days: PH.TU_D };
  const results = () => (TR.res || []).filter(Boolean);
  function distanceAt(r, day) {  // km, as the page's chart computes it, but at any time and not only at its 241 samples
    const at = X.distances().at, t = day / PH.TU_D, a = at(r, t), b = at(TR.res[MODEL_IDS.indexOf('Ephemeris')], t);
    return a && b ? Math.max(1e-3, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * PH.L) : null;
  }
  function compare(threshold, day) {
    const D = X.distances(), out = {};
    for (const r of results()) {
      const o = out[r.model] = { ended: r.status === 'done' ? 'ran to the end' : r.status, last_day: num(r.t[r.t.length - 1] * PH.TU_D, 2) };
      const s = D && D.s.find(x => x.id === r.model);
      if (!s) continue;
      o.km_from_ephemeris = sig(distanceAt(r, day), 4);
      const largest = Math.max(...s.v.filter(Number.isFinite));
      o.largest_km = sig(largest, 4);
      if (threshold !== undefined) { const n = s.v.findIndex(v => v > threshold); o.first_day_over_threshold = n < 0 ? null : num(n / D.N * D.dd, 2); }
    }
    return out;
  }
  function comparison(threshold, day) {
    const D = X.distances(), rows = compare(threshold, day);
    const known = Object.keys(rows).filter(m => typeof rows[m].km_from_ephemeris === 'number').sort((a, b) => rows[a].km_from_ephemeris - rows[b].km_from_ephemeris);
    return { epoch: epochOut(), days: +$('dur').value, at_day: day, ...(threshold !== undefined ? { threshold_km: threshold } : {}), closest_to_ephemeris_first: known, models: rows,
      distance_measured: $('anchor').value === 'frame' ? 'in the CR3BP rotating frame' : 'from each model\'s own nearest primary',
      ...(D ? {} : { note: 'The Ephemeris model is off, so there is nothing to compare with.' }) };
  }
  function checkDay(day) {
    const last = +$('dur').value;
    if (day === undefined) return last;
    if (day > last) throw new Error(`The trajectories run for ${last} days. Run trajectory.run with more days first.`);
    return day;
  }
  function ready() { X.settle(); if (!results().length) throw new Error('No model is switched on. Run trajectory.run with some models first.'); }

  const hierarchy = [...document.querySelectorAll('#dia .node')].map(g => g.getAttribute('data-k'));
  const infoOf = k => INFO[k === 'Eph' || k === 'EphNP' ? 'Ephemeris' : k] || INFO['2BP'];
  const date = { type: 'string', about: 'Day in 2026, such as 2026-03-01. The maps are for every second day; the day used is returned.' };

  ClaireBridge.start({
    app: 'Cislunar Model Explorer',
    ready: () => !!TR.res,
    commands: {
      state: { about: 'What is on the screen: tab, epoch, tolerance, map, picked point, starting state, models and length of the trajectories.', say: ['what is on the screen'],
        run: () => ({ tab: st.tab === 'map' ? 'map' : 'trajectories', ...mapOut(), point: pointOut(), start: startOut(), days: +$('dur').value, models_on: MODEL_IDS.filter(m => TR.on[m]), ...units }) },
      'map.show': {
        about: 'Model map around the Moon: set the date, the tolerance and what is colored, and return the share of the map where each model passes. Error = |ephemeris minus model acceleration| / central gravity.',
        say: ['show where the CR3BP is good enough', 'which model do I need at 1e-4', 'model map for March 1'],
        args: { date, tolerance: { type: 'number', min: 1e-8, max: 0.1, about: 'Relative acceleration error allowed. The page moves in quarter powers of ten; the value used is returned.' },
          color_by: { type: 'enum', values: ['best', ...G.models], about: 'best = the simplest model that passes, or one model to see its error.' } },
        run: a => {
          X.showTab('map');
          if (a.date !== undefined) setDate(a.date);
          if (a.tolerance !== undefined) setTolerance(a.tolerance);
          if (a.color_by !== undefined) fire($('mapview'), a.color_by);
          look('mapwrap');
          return { ...mapOut(), passes: shares() };
        } },
      'map.point': {
        about: 'Pick a point near the Moon and return every model\'s error there, and the simplest model that passes, for the epoch and tolerance on screen.',
        say: ['which model is good enough 3000 km above the Moon', 'error of the BCR4BP at 10000 km toward Earth'],
        args: { altitude_km: { type: 'number', about: 'Altitude above the lunar surface, 10 to 1,500,000 km. The page has 48 steps; the one used is returned.' },
          angle_deg: { type: 'number', about: 'Direction from the Moon, counterclockwise: 0 away from Earth, 90 the way the Moon moves, 180 toward Earth.' }, date,
          tolerance: { type: 'number', min: 1e-8, max: 0.1 } },
        run: a => {
          X.showTab('map');
          pickPoint(a);
          if (a.date !== undefined) setDate(a.date);
          if (a.tolerance !== undefined) setTolerance(a.tolerance);
          X.drawMapAll(); look('mapwrap');
          const e = X.decode(st.e), { i, j } = st.sel, k = X.best(e, i, j);
          if (k < 0) return { ...mapOut(), point: pointOut(), simplest_adequate: null, errors: null, note: 'The map has no data at this point on this date, because it is too close to Earth. Pick another point or date.' };
          return { ...mapOut(), point: pointOut(), simplest_adequate: k === NM ? null : X.nameOf(k), ...(k === NM ? { note: 'None of the ten models passes here; the page colors it as Ephemeris.' } : {}),
            errors: Object.fromEntries(G.models.map((m, n) => [m, { error: err(X.val(e, n, i, j)), passes: X.val(e, n, i, j) < st.lt }])) };
        } },
      'map.year': {
        about: 'Each model\'s error at the picked point through 2026: smallest, middle and largest value, when it is largest, and how often it passes the tolerance.',
        say: ['how does the error change over the year', 'when is the CR3BP worst'],
        run: () => {
          X.showTab('map');
          const { i, j } = st.sel, out = {};
          const byDate = ROWS.map((r, e) => { const a = X.decode(e); return { on: r.epoch, v: G.models.map((_, k) => X.val(a, k, i, j)) }; }).filter(d => !d.v.some(Number.isNaN));
          const n = byDate.length, missing = ROWS.length - n;
          if (n) G.models.forEach((m, k) => {
            const s = byDate.map(d => d.v[k]).sort((a, b) => a - b), top = s[n - 1];
            out[m] = { smallest: err(s[0]), middle: err(s[n >> 1]), largest: err(top), largest_on: byDate.find(d => d.v[k] === top).on, passes_percent: Math.round(100 * s.filter(x => x < st.lt).length / n) };
          });
          look('timeline');
          return { point: pointOut(), tolerance: sig(10 ** st.lt, 3), epochs: n, models: n ? out : null,
            ...(missing ? { note: `The map has no data at this point on ${missing} of its ${ROWS.length} dates, because it is too close to Earth. They are left out.` } : {}) };
        } },
      'model.about': {
        about: 'Show a model in the hierarchy and return its assumptions and whether it is coherent.', say: ['what does the QHR4BP assume', 'is the BCR4BP coherent'],
        args: { model: { type: 'enum', values: hierarchy, required: true, about: 'Eph is the ephemeris model; EphNP adds nonspherical gravity and other forces.' } },
        run: ({ model }) => {
          X.showTab('map');
          document.querySelector(`#dia .node[data-k="${model}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
          look('mpanel');
          const I = infoOf(model);
          return { model, name: I.full, assumptions: I.bullets, coherence: I.kind, why: I.why };
        } },
      'trajectory.run': {
        about: 'Fly one starting state in several models and compare each with the ephemeris trajectory. Settings left out stay as they are. Planar start in the CR3BP rotating frame.',
        say: ['compare the DRO in all models', 'fly a 100 km lunar orbit for 3 days', 'start at rest at L1 on June 1', 'how far does the CR3BP drift from the ephemeris'],
        args: { preset: { type: 'enum', values: Object.keys(presets), about: 'A ready-made start. It sets the days too, and the two orbits near the Moon also set other_models_start_from to nearest_primary. Leave both out unless the user wants others.' },
          x: { type: 'number', about: 'Nondimensional position, barycenter at 0, Moon at 0.98785.' }, y: { type: 'number' },
          vx_km_s: { type: 'number', about: 'Rotating-frame velocity.' }, vy_km_s: { type: 'number' },
          days: { type: 'integer', min: 1, max: 60 }, models: { type: 'list', about: `Any of ${MODEL_IDS.join(', ')}. Keep Ephemeris in, since the others are compared with it.` },
          other_models_start_from: { type: 'enum', values: Object.keys(starts), about: 'same_point: same position and velocity in the CR3BP frame. nearest_primary: same state relative to each model\'s own Moon or Earth, the right choice for an orbit around one of them.' },
          date, threshold_km: { type: 'number', min: 0.001, about: 'Also give the first day each model is farther than this from the ephemeris.' } },
        run: a => {
          const given = ['x', 'y', 'vx_km_s', 'vy_km_s'].filter(k => a[k] !== undefined);
          if (a.preset && given.length) throw new Error('Give a preset or a starting state, not both.');
          const wrong = (a.models || []).filter(m => !MODEL_IDS.includes(m));
          if (wrong.length) throw new Error(`Unknown model ${wrong.join(', ')}. Models: ${MODEL_IDS.join(', ')}.`);
          if (a.models && !a.models.length) throw new Error('Name at least one model.');
          X.showTab('traj');
          if (a.date !== undefined) setDate(a.date);
          if (a.preset) document.querySelector(`[data-preset="${presets[a.preset]}"]`).click();
          if (given.length) {
            const { q, w } = TR.ic;
            TR.ic = { q: [a.x ?? q[0], a.y ?? q[1], 0], w: [a.vx_km_s !== undefined ? a.vx_km_s / PH.VU : w[0], a.vy_km_s !== undefined ? a.vy_km_s / PH.VU : w[1], 0] };
            X.writeIC();
          }
          if (a.other_models_start_from) $('anchor').value = starts[a.other_models_start_from];
          if (a.days !== undefined) fire($('dur'), a.days);
          if (a.models) X.setAll(a.models);
          X.propagate(); look('plotwrap');
          return { start: startOut(), ...comparison(a.threshold_km, +$('dur').value), ...units };
        } },
      'trajectory.compare': {
        about: 'Distance of each model from the ephemeris on a given day of the trajectories on screen, and the first day over a threshold.',
        say: ['which model is closest after 10 days', 'when does the CR3BP drift 1000 km'],
        args: { day: { type: 'number', min: 0, max: 60, about: 'Default: the last day.' }, threshold_km: { type: 'number', min: 0.001 } },
        run: ({ day, threshold_km }) => {
          ready(); day = checkDay(day);
          X.showTab('traj');
          TR.tFrac = day / +$('dur').value; $('tt').value = Math.round(TR.tFrac * 1000); X.updateTT(); X.showTab('traj'); look('div');
          return comparison(threshold_km, day);
        } },
      'trajectory.points': {
        about: 'One model\'s trajectory as rows (day, x, y, z), evenly thinned. Nondimensional CR3BP rotating frame. The integrator\'s steps are uneven in time.',
        say: ['give me the trajectory data'],
        args: { model: { type: 'enum', values: MODEL_IDS, required: true }, limit: { type: 'integer', min: 2, max: 20000, default: 500 } },
        run: ({ model, limit }) => {
          X.settle();
          const r = results().find(r => r.model === model);
          if (!r) throw new Error(`${model} is switched off. Run trajectory.run with it in models first.`);
          const N = r.t.length, n = Math.min(limit, N), rows = [];
          for (let k = 0; k < n; k++) { const i = n === 1 ? 0 : Math.round(k * (N - 1) / (n - 1)); rows.push([num(r.t[i] * PH.TU_D, 9), num(r.x[i], 12), num(r.y[i], 12), num(r.z[i], 12)]); }
          return { model, columns: ['day', 'x', 'y', 'z'], total: N, returned: n, ended: r.status === 'done' ? 'ran to the end' : r.status, start: startOut(), ...units, rows };
        } },
      'view.show': {
        about: 'Switch between the model map and the trajectories, zoom the trajectory plot, or play it.', say: ['go to the map', 'zoom in on the Moon', 'animate it'],
        args: { tab: { type: 'enum', values: ['map', 'trajectories'] }, zoom: { type: 'enum', values: ['earth_moon', 'moon', 'wide'] }, animate: { type: 'boolean' } },
        run: ({ tab, zoom, animate }) => {
          if (tab === 'map' && (zoom || animate !== undefined)) throw new Error('zoom and animate belong to the trajectories tab.');
          if (tab || zoom || animate !== undefined) X.showTab(tab === 'map' ? 'map' : 'traj');
          if (tab || zoom || animate) look(st.tab === 'map' ? 'mapwrap' : 'plotwrap');
          if (zoom) { X.setZoom({ earth_moon: 'em', moon: 'moon', wide: 'wide' }[zoom]); X.drawPlot(); }
          if (animate !== undefined && animate !== !!TR.anim) $('tplay').click();
          return { tab: st.tab === 'map' ? 'map' : 'trajectories', animating: !!TR.anim };
        } },
    },
  });
})();
