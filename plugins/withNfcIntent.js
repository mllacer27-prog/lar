// Plugin de Expo: registra un filtro NDEF_DISCOVERED para cada esquema de Lar (lar y lucesnfc), de modo que
// al tocar una pegatina Android abre Lar directamente, sin selector de aplicaciones. Es idempotente:
// si el filtro de un esquema ya existe, no lo duplica.
const { withAndroidManifest } = require('@expo/config-plugins');

const SCHEMES = ['lar', 'lucesnfc'];
const NDEF = 'android.nfc.action.NDEF_DISCOVERED';

function nameOf(node) {
  return node && node.$ ? node.$['android:name'] : undefined;
}

module.exports = function withNfcIntent(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application && cfg.modResults.manifest.application[0];
    const activities = (app && app.activity) || [];
    const main = activities.find((a) => nameOf(a) === '.MainActivity');
    if (!main) return cfg;

    main['intent-filter'] = main['intent-filter'] || [];
    const present = new Set();
    for (const f of main['intent-filter']) {
      const isNdef = (f.action || []).some((a) => nameOf(a) === NDEF);
      if (!isNdef) continue;
      for (const d of f.data || []) {
        if (d.$ && d.$['android:scheme']) present.add(d.$['android:scheme']);
      }
    }
    for (const scheme of SCHEMES) {
      if (present.has(scheme)) continue;
      main['intent-filter'].push({
        action: [{ $: { 'android:name': NDEF } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:scheme': scheme } }],
      });
    }
    return cfg;
  });
};
