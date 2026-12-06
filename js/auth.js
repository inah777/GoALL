/* ==========================================================
   auth.js – Firebase Authentication
   • Email + password (sign up, log in, reset)
   • Phone number + SMS code (needs Firebase Blaze plan)
   • Guest (anonymous) – can be upgraded to an email account later
     without losing data (linkWithCredential)
   ========================================================== */

const Auth = (function () {
  const cloud = () => window.GoALLCloud;
  let confirmation = null;
  let verifier = null;

  function need() {
    const c = cloud();
    if (!c || !c.available) throw { code: 'offline' };
    return c;
  }

  /* Friendly error text (translated through t()) */
  function message(err) {
    const map = {
      'offline': 'errOffline',
      'auth/email-already-in-use': 'errEmailUsed',
      'auth/invalid-email': 'errEmail',
      'auth/weak-password': 'errWeakPw',
      'auth/wrong-password': 'errLogin',
      'auth/user-not-found': 'errLogin',
      'auth/invalid-credential': 'errLogin',
      'auth/invalid-login-credentials': 'errLogin',
      'auth/too-many-requests': 'errTooMany',
      'auth/network-request-failed': 'errOffline',
      'auth/invalid-phone-number': 'errPhone',
      'auth/invalid-verification-code': 'errCode',
      'auth/billing-not-enabled': 'errPhoneBilling',
      'auth/operation-not-allowed': 'errMethodOff',
      'auth/admin-restricted-operation': 'errMethodOff',
      'auth/credential-already-in-use': 'errEmailUsed'
    };
    const key = map[err && err.code];
    return key ? t(key) : t('errGeneric') + (err && err.code ? ' (' + err.code + ')' : '');
  }

  async function signUp(name, email, password) {
    const c = need();
    const current = c.auth.currentUser;
    let cred;
    if (current && current.isAnonymous) {
      // keep the guest's data: upgrade the anonymous account
      const emailCred = firebase.auth.EmailAuthProvider.credential(email, password);
      cred = await current.linkWithCredential(emailCred);
    } else {
      cred = await c.auth.createUserWithEmailAndPassword(email, password);
    }
    await cred.user.updateProfile({ displayName: name });
    cred.user.sendEmailVerification().catch(() => {});
    return cred.user;
  }

  async function logIn(email, password) {
    const c = need();
    const cred = await c.auth.signInWithEmailAndPassword(email, password);
    return cred.user;
  }

  async function resetPassword(email) {
    const c = need();
    await c.auth.sendPasswordResetEmail(email);
  }

  async function sendCode(phone, containerId) {
    const c = need();
    if (!verifier) verifier = new firebase.auth.RecaptchaVerifier(containerId, { size: 'invisible' });
    // Mauritius numbers: add +230 if the user typed a local number
    let num = phone.replace(/[\s-]/g, '');
    if (!num.startsWith('+')) num = '+230' + num.replace(/^0+/, '');
    confirmation = await c.auth.signInWithPhoneNumber(num, verifier);
    return num;
  }

  async function confirmCode(code) {
    if (!confirmation) throw { code: 'auth/invalid-verification-code' };
    const cred = await confirmation.confirm(code);
    return cred.user;
  }

  async function guest() {
    const c = cloud();
    if (!c || !c.available) return null;            // offline guest = local only
    const cred = await c.auth.signInAnonymously();
    return cred.user;
  }

  async function signOut() {
    const c = cloud();
    if (c && c.available) await c.auth.signOut();
  }

  function current() {
    const c = cloud();
    return c && c.available ? c.auth.currentUser : null;
  }

  return { signUp, logIn, resetPassword, sendCode, confirmCode, guest, signOut, current, message };
})();
