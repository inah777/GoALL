/* ==========================================================
   Cloud Function – send a push notification when an alert is posted.
   OPTIONAL: needs the Firebase Blaze (pay-as-you-go) plan.
   Deploy:  npm i -g firebase-tools
            firebase login
            firebase init functions   (choose existing project goall-2b7fe, JavaScript)
            copy this file + package.json into functions/
            firebase deploy --only functions
   Without this, GoALL still shows alerts in the app and as
   system notifications while the app is open.
   ========================================================== */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();

exports.pushOnAlert = onDocumentCreated({ document: 'alerts/{id}', region: 'europe-west1' }, async event => {
  const a = event.data.data();
  if (!a || !a.active) return;
  const everyone = ['cyclone', 'weather'].includes(a.type);
  const db = getFirestore();
  const snap = await db.collection('pushTokens').get();
  const tokens = [];
  snap.forEach(d => {
    const t = d.data();
    if (everyone || !(t.routes && t.routes.length) || (a.routes || []).some(r => t.routes.includes(r))) tokens.push(d.id);
  });
  if (!tokens.length) return;
  // FCM accepts up to 500 tokens per call
  for (let i = 0; i < tokens.length; i += 500) {
    const res = await getMessaging().sendEachForMulticast({
      tokens: tokens.slice(i, i + 500),
      webpush: { notification: { title: a.title, body: a.body || '', tag: 'goall-' + event.params.id }, fcmOptions: { link: '/' } }
    });
    // remove tokens that are no longer valid
    res.responses.forEach((r, k) => {
      if (!r.success && /registration-token-not-registered|invalid-argument/.test(r.error && r.error.code)) {
        db.collection('pushTokens').doc(tokens[i + k]).delete().catch(() => {});
      }
    });
  }
});
