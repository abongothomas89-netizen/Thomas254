// WISHBOT pairing site frontend — pairing code + QR, status polling.
'use strict';

const $ = (id) => document.getElementById(id);
const els = {
  tabCode: $('tab-code'), tabQr: $('tab-qr'),
  panelCode: $('panel-code'), panelQr: $('panel-qr'),
  form: $('pair-form'), phone: $('phone'), pairBtn: $('pair-btn'),
  codeBox: $('code-box'), pairCode: $('pair-code'), copyCode: $('copy-code'),
  codeCountdown: $('code-countdown'),
  qrBtn: $('qr-btn'), qrBox: $('qr-box'), qrImg: $('qr-img'),
  qrCountdown: $('qr-countdown'),
  status: $('status'),
  doneBox: $('done-box'), doneNote: $('done-note'),
  sessionId: $('session-id'), copySession: $('copy-session'),
  ownerLink: $('owner-link'),
};

let pollTimer = null;
let countdownTimer = null;
let currentId = null;

function setStatus(text, kind = '') {
  els.status.textContent = text;
  els.status.className = 'status' + (kind ? ' ' + kind : '');
}

function stopTimers() {
  clearInterval(pollTimer);
  clearInterval(countdownTimer);
  pollTimer = countdownTimer = null;
}

function startCountdown(expiresAt, el) {
  clearInterval(countdownTimer);
  const tick = () => {
    const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
    el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    if (left <= 0) clearInterval(countdownTimer);
  };
  tick();
  countdownTimer = setInterval(tick, 500);
}

async function copyText(text, btn, doneLabel) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const original = btn.textContent;
  btn.textContent = doneLabel;
  setTimeout(() => { btn.textContent = original; }, 2000);
}

function showDone(data) {
  stopTimers();
  els.codeBox.classList.add('hidden');
  els.qrBox.classList.add('hidden');
  els.doneBox.classList.remove('hidden');
  els.doneNote.textContent = data.messageSent
    ? '📲 Your SESSION_ID has been sent to your WhatsApp number. It is also shown once below as a backup — copy it now.'
    : '⚠️ We could not send the WhatsApp message, so copy your SESSION_ID from below right now — it is shown only once.';
  if (data.sessionId) els.sessionId.value = data.sessionId;
  setStatus('✅ Paired successfully!', 'ok');
  els.pairBtn.disabled = false;
  els.qrBtn.disabled = false;
  els.doneBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function handleStatus(data) {
  if (!data || typeof data !== 'object') return;
  if (data.status === 'code' && data.code) {
    els.pairCode.textContent = data.code;
    els.codeBox.classList.remove('hidden');
    if (data.expiresAt) startCountdown(data.expiresAt, els.codeCountdown);
    setStatus('⏳ Waiting for you to enter the code in WhatsApp…');
  } else if (data.status === 'qr' && data.qr) {
    els.qrImg.src = data.qr;
    els.qrBox.classList.remove('hidden');
    if (data.expiresAt) startCountdown(data.expiresAt, els.qrCountdown);
    setStatus('⏳ Waiting for you to scan the QR code…');
  } else if (data.status === 'connected') {
    setStatus('🔗 Connected! Sending your SESSION_ID to your WhatsApp…');
  } else if (data.status === 'done') {
    showDone(data);
  } else if (data.status === 'expired') {
    stopTimers();
    setStatus('⌛ That attempt expired. Start again to get a fresh code.', 'error');
    els.pairBtn.disabled = false;
    els.qrBtn.disabled = false;
  } else if (data.status === 'error') {
    stopTimers();
    setStatus('❌ ' + (data.error || 'Pairing failed. Please try again.'), 'error');
    els.pairBtn.disabled = false;
    els.qrBtn.disabled = false;
  }
}

function startPolling(id) {
  currentId = id;
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const res = await fetch('/api/status/' + id);
      const data = await res.json();
      if (res.ok) handleStatus(data);
      else if (res.status === 404) {
        stopTimers();
        setStatus('⌛ That attempt expired. Start again to get a fresh code.', 'error');
        els.pairBtn.disabled = false;
        els.qrBtn.disabled = false;
      }
    } catch { /* transient network error: keep polling */ }
  }, 2000);
}

function selectTab(which) {
  const code = which === 'code';
  els.tabCode.classList.toggle('active', code);
  els.tabQr.classList.toggle('active', !code);
  els.tabCode.setAttribute('aria-selected', String(code));
  els.tabQr.setAttribute('aria-selected', String(!code));
  els.panelCode.classList.toggle('hidden', !code);
  els.panelQr.classList.toggle('hidden', code);
}
els.tabCode.addEventListener('click', () => selectTab('code'));
els.tabQr.addEventListener('click', () => selectTab('qr'));

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const phone = els.phone.value.replace(/\D/g, '');
  if (phone.length < 7 || phone.length > 15 || phone.startsWith('0')) {
    setStatus('❌ Enter your full number with country code, digits only (no leading 0). Example: 254136114450', 'error');
    els.phone.focus();
    return;
  }
  stopTimers();
  els.doneBox.classList.add('hidden');
  els.codeBox.classList.add('hidden');
  els.pairBtn.disabled = true;
  setStatus('⏳ Asking WhatsApp for your pairing code…');
  try {
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (!res.ok && res.status !== 202) {
      setStatus('❌ ' + (data.error || 'Could not start pairing. Try again.'), 'error');
      els.pairBtn.disabled = false;
      return;
    }
    handleStatus(data);
    if (data.id) startPolling(data.id);
    if (data.status === 'pending') setStatus('⏳ Asking WhatsApp for your pairing code…');
  } catch {
    setStatus('❌ Network error. Check your connection and try again.', 'error');
    els.pairBtn.disabled = false;
  }
});

els.qrBtn.addEventListener('click', async () => {
  stopTimers();
  els.doneBox.classList.add('hidden');
  els.qrBox.classList.add('hidden');
  els.qrBtn.disabled = true;
  setStatus('⏳ Asking WhatsApp for a QR code…');
  try {
    const res = await fetch('/api/qr', { method: 'POST' });
    const data = await res.json();
    if (!res.ok && res.status !== 202) {
      setStatus('❌ ' + (data.error || 'Could not start QR pairing. Try again.'), 'error');
      els.qrBtn.disabled = false;
      return;
    }
    handleStatus(data);
    if (data.id) startPolling(data.id);
    if (data.status === 'pending') setStatus('⏳ Asking WhatsApp for a QR code…');
  } catch {
    setStatus('❌ Network error. Check your connection and try again.', 'error');
    els.qrBtn.disabled = false;
  }
});

els.copyCode.addEventListener('click', () =>
  copyText(els.pairCode.textContent.replace('-', ''), els.copyCode, '✅ Copied!'));
els.copySession.addEventListener('click', () =>
  copyText(els.sessionId.value, els.copySession, '✅ Copied!'));

// Owner number / site name from server config (env-driven).
fetch('/api/config')
  .then((r) => r.json())
  .then((cfg) => {
    if (cfg.ownerNumber) {
      els.ownerLink.textContent = '+' + cfg.ownerNumber;
      els.ownerLink.href = 'https://wa.me/' + cfg.ownerNumber;
    }
    if (cfg.siteName) document.title = cfg.siteName + ' — Pair your WhatsApp';
  })
  .catch(() => {});
