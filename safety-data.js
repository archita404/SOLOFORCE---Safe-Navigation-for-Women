/* Provider-independent safety data contract and bounded route weighting. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoloForceSafetyData = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const DEFAULTS = {
    freshnessWindowMs: 7 * 24 * 60 * 60 * 1000,
    staleAfterMs: 30 * 24 * 60 * 60 * 1000,
    proximityKm: 0.2,
    maxImpactPerReport: 5,
    maxTotalImpact: 18
  };
  const severityWeight = { low: 0.35, medium: 0.65, high: 1 };

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function validCoordinate(n) { return typeof n === 'number' && Number.isFinite(n) && n >= -180 && n <= 180; }
  function normalizeRecord(raw, defaults) {
    const r = raw || {}, lat = Number(r.lat ?? r.latitude), lng = Number(r.lng ?? r.lon ?? r.longitude);
    if (!validCoordinate(lat) || !validCoordinate(lng) || lat < -90 || lat > 90) return null;
    const observedAt = r.observedAt || r.ts || r.timestamp || null;
    const parsedTimestamp = observedAt ? Date.parse(observedAt) : NaN;
    const timestampStatus = !observedAt ? 'missing' : Number.isNaN(parsedTimestamp) ? 'invalid' : parsedTimestamp > Date.now() ? 'future' : 'valid';
    const verificationStatus = r.verificationStatus || r.verification || (r.verified === true ? 'verified' : r.verified === false ? 'unverified' : defaults.verificationStatus || 'unverified');
    return {
      id: String(r.id || `${defaults.source}-${lat}-${lng}-${observedAt || 'unknown'}`),
      lat, lng,
      category: String(r.category || r.type || 'other'),
      severity: ['low', 'medium', 'high'].includes(String(r.severity).toLowerCase()) ? String(r.severity).toLowerCase() : 'medium',
      observedAt: !Number.isNaN(parsedTimestamp) ? new Date(parsedTimestamp).toISOString() : null,
      timestampStatus,
      source: defaults.source,
      verificationStatus: String(verificationStatus),
      confidence: clamp(Number.isFinite(Number(r.confidence)) ? Number(r.confidence) : defaults.confidence ?? 0.5, 0, 1),
      metadata: { ...(r.metadata || {}), ...(r.radius ? { radiusKm: Number(r.radius) / 1000 } : {}), ...(r.desc ? { description: String(r.desc).slice(0, 500) } : {}) }
    };
  }
  function adaptRecords(records, defaults) { return (Array.isArray(records) ? records : []).map(r => normalizeRecord(r, defaults)).filter(Boolean); }
  function adaptKolkataDemo(data) {
    const crime = adaptRecords((data && data.crimeZones) || [], { source: 'Kolkata demo dataset', verificationStatus: 'demo', confidence: 0.65 });
    const lighting = adaptRecords((data && data.lightingZones) || [], { source: 'Kolkata demo dataset', verificationStatus: 'demo', confidence: 0.65 });
    return crime.concat(lighting.map(r => ({ ...r, category: 'poor_lighting' })));
  }
  function adaptFirestoreReports(reports) {
    return adaptRecords(reports, { source: 'Firestore community reports', verificationStatus: 'unverified', confidence: 0.35 });
  }
  function ageMs(record, now) { const parsed = record.observedAt ? Date.parse(record.observedAt) : NaN; return Number.isFinite(parsed) && parsed <= now ? now - parsed : Infinity; }
  function freshnessFactor(record, now, config) {
    const age = ageMs(record, now), window = config.freshnessWindowMs;
    return Number.isFinite(age) ? clamp(1 - age / window, 0, 1) : 0;
  }
  function dedupe(records) {
    const seen = new Map();
    records.forEach(r => { const key = `${r.category}|${r.lat.toFixed(4)}|${r.lng.toFixed(4)}|${r.severity}`; if (!seen.has(key)) seen.set(key, r); });
    return Array.from(seen.values());
  }
  function scoreReports(waypoints, records, now = Date.now(), options = {}) {
    const config = { ...DEFAULTS, ...options }, unique = dedupe(records), impacts = [];
    unique.forEach(r => {
      let closestDistance = Infinity;
      waypoints.forEach(pt => { const distance = options.distanceFn ? options.distanceFn(pt[0], pt[1], r.lat, r.lng) : 0; if (distance < closestDistance) closestDistance = distance; });
      if (closestDistance > config.proximityKm) return;
      const freshness = freshnessFactor(r, now, config);
      if (freshness <= 0) return;
      const verification = r.verificationStatus === 'verified' ? 1 : r.verificationStatus === 'demo' ? 0.75 : 0.35;
      const impact = Math.min(config.maxImpactPerReport, 8 * severityWeight[r.severity] * freshness * verification * r.confidence * (1 - closestDistance / config.proximityKm));
      if (impact > 0) impacts.push({ record: r, impact, freshness, distance: closestDistance, ageMs: ageMs(r, now) });
    });
    const total = Math.min(config.maxTotalImpact, impacts.reduce((sum, x) => sum + x.impact, 0));
    impacts.sort((a, b) => b.impact - a.impact);
    return { penalty: total, factors: impacts.slice(0, 3), count: impacts.length, ageMs: impacts[0]?.ageMs ?? null };
  }
  function scoreBaseline(records, waypoints, distanceFn) {
    const result = { crimeClose: 0, lightingClose: 0 };
    records.filter(r => r.verificationStatus === 'demo').forEach(r => {
      const closest = Math.min(...waypoints.map(pt => distanceFn(pt[0], pt[1], r.lat, r.lng)));
      const radius = Number(r.metadata?.radiusKm) || (r.category === 'poor_lighting' ? 0.2 : 0.25);
      if (closest <= radius) {
        if (r.category === 'poor_lighting') result.lightingClose++;
        else result.crimeClose += r.severity === 'high' ? 1.5 : 1;
      }
    });
    return result;
  }
  function applyRouteVariantModifier(score, index) {
    if (index === 1) return Math.max(10, Math.round(score * 0.85));
    if (index === 2) return Math.max(10, Math.round(score * 0.55));
    return score;
  }
  function summarize(records, now = Date.now(), options = {}) {
    const config = { ...DEFAULTS, ...options }, live = records.filter(r => r.verificationStatus !== 'demo'), ages = live.map(r => ageMs(r, now)).filter(Number.isFinite);
    const freshest = ages.length ? Math.min(...ages) : null;
    const status = !live.length ? (records.some(r => r.verificationStatus === 'demo') ? 'demo-fallback' : 'no-data') : !ages.length ? 'no-data' : ages.every(age => age > config.staleAfterMs) ? 'stale' : 'live';
    return { recordCount: records.length, liveCount: live.length, status, ageMs: freshest };
  }
  function createProviderRegistry() {
    const providers = new Map();
    return {
      register(name, adapter) { if (!name || !adapter || typeof adapter.load !== 'function') throw new Error('Provider requires a name and load()'); providers.set(name, adapter); },
      async loadAll(context) { const results = []; for (const [name, provider] of providers) { try { results.push({ name, records: await provider.load(context), available: true }); } catch (error) { results.push({ name, records: [], available: false, error: error.message }); } } return results; },
      names() { return Array.from(providers.keys()); }
    };
  }
  return { DEFAULTS, normalizeRecord, adaptKolkataDemo, adaptFirestoreReports, freshnessFactor, scoreReports, scoreBaseline, applyRouteVariantModifier, summarize, dedupe, createProviderRegistry };
});
