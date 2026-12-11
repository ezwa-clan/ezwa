// Firebase مشترك (تطبيق واحد للموقع كله)
import CONFIG from './config.js?v=202612120156';

const FB = CONFIG.firebase || {};
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const sdk = name => import(SDK + 'firebase-' + name + '.js');
let p = null;
export function app() {
  if (!p) p = sdk('app').then(({ initializeApp, getApps, getApp }) => getApps().length ? getApp() : initializeApp({
    apiKey: FB.apiKey, authDomain: FB.authDomain || `${FB.projectId}.firebaseapp.com`, projectId: FB.projectId
  }));
  return p;
}
