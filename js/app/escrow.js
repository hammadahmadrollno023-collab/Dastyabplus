'use strict';
/* ================================================================
   escrow.js — Payment Gateway, Escrow, Refunds, Receipts & Wallet UI
   ================================================================ */

const ESCROW_STATUS_LABELS = {
  pending_payment: { label: 'Pending',                  cls: 'badge-warn',      icon: 'fa-clock' },
  failed:          { label: 'Failed',                   cls: 'badge-danger',    icon: 'fa-times-circle' },
  in_escrow:       { label: 'Held in Escrow',           cls: 'badge-info',      icon: 'fa-lock' },
  delivered:       { label: 'Delivered (In Escrow)',    cls: 'badge-warn',      icon: 'fa-box-open' },
  on_hold:         { label: 'On Hold',                  cls: 'badge-danger',    icon: 'fa-pause-circle' },
  released:        { label: 'Released',                 cls: 'badge-success',   icon: 'fa-check-circle' },
  refund_pending:  { label: 'Refund Pending',           cls: 'badge-warn',      icon: 'fa-hourglass-half' },
  refunded:        { label: 'Refunded',                 cls: 'badge-secondary', icon: 'fa-undo' },
};

const PK_BANKS = [
  { id: 'HBL',                label: 'Habib Bank Limited (HBL)',          min: 14, max: 14 },
  { id: 'UBL',                label: 'United Bank Limited (UBL)',         min: 8,  max: 13 },
  { id: 'MCB',                label: 'MCB Bank Limited',                  min: 16, max: 16 },
  { id: 'Allied Bank',        label: 'Allied Bank Limited (ABL)',         min: 12, max: 16 },
  { id: 'Bank Alfalah',       label: 'Bank Alfalah Limited',              min: 10, max: 14 },
  { id: 'Meezan Bank',        label: 'Meezan Bank Limited',               min: 14, max: 14 },
  { id: 'Faysal Bank',        label: 'Faysal Bank Limited',               min: 10, max: 16 },
  { id: 'NBP',                label: 'National Bank of Pakistan (NBP)',   min: 10, max: 14 },
  { id: 'BOP',                label: 'The Bank of Punjab (BOP)',          min: 10, max: 16 },
  { id: 'Askari Bank',        label: 'Askari Bank Limited',               min: 13, max: 16 },
  { id: 'Bank AL Habib',      label: 'Bank AL Habib Limited',             min: 14, max: 17 },
  { id: 'JS Bank',            label: 'JS Bank Limited',                   min: 10, max: 14 },
  { id: 'Soneri Bank',        label: 'Soneri Bank Limited',               min: 11, max: 14 },
  { id: 'Standard Chartered', label: 'Standard Chartered Pakistan',       min: 10, max: 14 },
  { id: 'Habib Metropolitan', label: 'Habib Metropolitan Bank',           min: 10, max: 16 },
  { id: 'Dubai Islamic Bank', label: 'Dubai Islamic Bank Pakistan',       min: 10, max: 14 },
  { id: 'BankIslami',         label: 'BankIslami Pakistan Limited',       min: 10, max: 15 },
  { id: 'Silkbank',           label: 'Silkbank Limited',                  min: 10, max: 14 },
  { id: 'Summit Bank',        label: 'Bank Makramah (Summit Bank)',       min: 10, max: 16 },
  { id: 'Samba Bank',         label: 'Samba Bank Limited',                min: 10, max: 14 },
  { id: 'Al Baraka Bank',     label: 'Al Baraka Bank (Pakistan)',         min: 10, max: 14 },
  { id: 'First Women Bank',   label: 'First Women Bank Limited',          min: 10, max: 14 },
  { id: 'Sindh Bank',         label: 'Sindh Bank Limited',                min: 10, max: 14 },
];

function escrowBadge(status) {
  const s = ESCROW_STATUS_LABELS[status] || { label: status || 'Pending', cls: 'badge-secondary', icon: 'fa-circle' };
  return `<span class="badge ${s.cls}"><i class="fas ${s.icon}"></i> ${esc(s.label)}</span>`;
}
window.escrowBadge = escrowBadge;

function payMethodLabel(m) {
  return { jazzcash: 'JazzCash', easypaisa: 'Easypaisa', card: 'Debit / Credit Card', bank: 'Bank Transfer' }[m] || (m || '—');
}
window.payMethodLabel = payMethodLabel;

function payMethodIcon(m) {
  return { jazzcash: 'fa-mobile-screen-button', easypaisa: 'fa-wallet', card: 'fa-credit-card', bank: 'fa-building-columns' }[m] || 'fa-money-bill';
}

function luhnCheck(num) {
  const d = String(num || '').replace(/[\s-]+/g, '');
  if (!/^\d{13,19}$/.test(d)) return false;
  let sum = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = parseInt(d[i], 10);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

function detectCardBrand(num) {
  const d = String(num || '').replace(/\D/g, '');
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^220[0-4]|^6/.test(d)) return 'UnionPay / PayPak';
  return '';
}

function fmtTs(ts) {
  return ts ? new Date(ts * 1000).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

// ── Payment Checkout (Customer) ──────────────────────────────────────────────
let _payState = { method: 'jazzcash', bankId: '', bookingId: 0 };

window.renderPaymentGateway = function(booking) {
  _payState = { method: 'jazzcash', bankId: '', bookingId: booking.id };
  const base = booking.price || booking.total || 0;
  const urg  = booking.urgent ? Math.max(0, (booking.total || 0) - base) : 0;

  return `<div class="view-inner" style="max-width:680px;">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
      <button class="secondary" style="width:auto;padding:7px 12px;min-height:auto;" onclick="window.navigate('bookings')"><i class="fas fa-arrow-left"></i> Back</button>
      <div class="view-title" style="margin:0;"><i class="fas fa-lock"></i> Secure Checkout</div>
    </div>
    <div class="view-sub">Your payment is protected by DastyabPlus Escrow and released only after service completion.</div>

    <div class="card checkout-summary" style="margin-bottom:18px;">
      <div class="item-row" style="margin-bottom:6px;">
        <div>
          <div style="font-size:var(--fs-lg);font-weight:700;">${esc(booking.skill)}</div>
          <div class="item-meta"><i class="fas fa-user"></i> Provider: ${esc(booking.name)} &nbsp;•&nbsp; <i class="fas fa-calendar"></i> ${esc(booking.date)} &nbsp;•&nbsp; Order #${booking.id}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:var(--fs-xs);color:var(--text-dim);">Total Payable</div>
          <div class="item-price" style="font-size:var(--fs-xl);">${money(booking.total)}</div>
        </div>
      </div>
      <div class="checkout-breakdown">
        <span>Service Fee: ${money(base)}</span>
        ${urg ? `<span>Urgent Priority: +${money(urg)}</span>` : ''}
        <span>Escrow Protection: Included</span>
      </div>
    </div>

    <div class="section-head"><h3>Select Payment Method</h3></div>
    <div id="payMethodList" class="pay-method-grid">
      ${['jazzcash', 'easypaisa', 'bank', 'card'].map((m, idx) => `
        <label class="pay-method-card${idx === 0 ? ' selected' : ''}" onclick="window.selectPayMethod('${m}')">
          <input type="radio" name="payMethod" value="${m}" id="pm_${m}" ${idx === 0 ? 'checked' : ''}>
          <span class="pm-icon"><i class="fas ${payMethodIcon(m)}"></i></span>
          <span>
            <span class="pm-title">${payMethodLabel(m)}</span>
            <span class="pm-sub">${m === 'jazzcash' ? '03XX Mobile Wallet' : m === 'easypaisa' ? '03XX Mobile Account' : m === 'bank' ? 'Pakistani Bank / IBAN' : 'Visa / Mastercard / PayPak'}</span>
          </span>
        </label>`).join('')}
    </div>

    <div class="card" id="payFieldsCard" style="margin-top:16px;">
      <div id="payFieldsBody"></div>
      <div id="payFormError" class="pay-error-banner" style="display:none;"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px;">
        <button type="button" class="primary" id="paySubmitBtn" style="flex:1;min-width:200px;" onclick="window.submitCheckoutPayment(${booking.id}, false)">
          <i class="fas fa-lock"></i> Pay ${money(booking.total)} Securely
        </button>
        <button type="button" class="secondary" id="payFailTestBtn" style="width:auto;padding:10px 14px;" onclick="window.submitCheckoutPayment(${booking.id}, true)" title="Test failed transaction handling">
          <i class="fas fa-circle-xmark"></i> Test Decline
        </button>
      </div>
      <div class="item-meta" style="text-align:center;margin-top:12px;">
        <i class="fas fa-shield-halved"></i> Encrypted checkout • Funds held safely in DastyabPlus Escrow
      </div>
    </div>
  </div>`;
};

window.selectPayMethod = function(m) {
  _payState.method = m;
  document.querySelectorAll('.pay-method-card').forEach(c => c.classList.remove('selected'));
  document.querySelector(`label[onclick*="'${m}'"]`)?.classList.add('selected');
  const radio = document.getElementById(`pm_${m}`);
  if (radio) radio.checked = true;
  renderMethodFields(m);
};

function renderMethodFields(m) {
  const body = document.getElementById('payFieldsBody');
  const errBox = document.getElementById('payFormError');
  if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
  if (!body) return;

  if (m === 'jazzcash' || m === 'easypaisa') {
    const label = m === 'jazzcash' ? 'JazzCash' : 'Easypaisa';
    body.innerHTML = `
      <div class="pay-field-group">
        <label for="payMobile">${label} Mobile Number <span class="req">*</span></label>
        <input type="tel" id="payMobile" maxlength="11" inputmode="numeric" placeholder="03001234567" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,11);window.clearFieldErr('payMobileErr')">
        <div class="field-hint">Enter your 11-digit Pakistani mobile number (03XXXXXXXXX).</div>
        <div class="field-err" id="payMobileErr"></div>
      </div>`;
    return;
  }

  if (m === 'bank') {
    body.innerHTML = `
      <div class="pay-field-group">
        <label for="payBankSearch">Pakistani Bank <span class="req">*</span></label>
        <div class="bank-select-wrap" id="bankSelectWrap">
          <input type="text" id="payBankSearch" autocomplete="off" placeholder="Search Pakistani bank (e.g. HBL, Meezan, UBL)…" onfocus="window.openBankDropdown()" oninput="window.filterBankDropdown(this.value)">
          <input type="hidden" id="payBankValue" value="${esc(_payState.bankId)}">
          <div class="bank-dropdown" id="payBankDropdown" style="display:none;"></div>
        </div>
        <div class="field-err" id="payBankErr"></div>
      </div>
      <div class="pay-field-group">
        <label for="payBankHolder">Account Holder Name <span class="req">*</span></label>
        <input type="text" id="payBankHolder" maxlength="80" placeholder="e.g. Muhammad Ahmed" oninput="window.clearFieldErr('payBankHolderErr')">
        <div class="field-err" id="payBankHolderErr"></div>
      </div>
      <div class="pay-field-group">
        <label for="payBankAccount">Account Number or Pakistani IBAN <span class="req">*</span></label>
        <input type="text" id="payBankAccount" maxlength="29" placeholder="PK36SCBL0000001123456702 or domestic account no." oninput="this.value=this.value.toUpperCase().replace(/[^A-Z0-9]/g,'');window.clearFieldErr('payBankAccountErr')">
        <div class="field-hint" id="payBankHint">IBAN: 24 alphanumeric characters starting with PK, or bank-specific domestic account number.</div>
        <div class="field-err" id="payBankAccountErr"></div>
      </div>`;
    renderBankOptions('');
    return;
  }

  if (m === 'card') {
    body.innerHTML = `
      <div class="pay-field-group">
        <label for="payCardNumber">Card Number <span class="req">*</span> <span id="cardBrandTag" class="card-brand-tag"></span></label>
        <input type="text" id="payCardNumber" maxlength="23" inputmode="numeric" placeholder="4242 4242 4242 4242" oninput="window.formatCardInput(this)">
        <div class="field-err" id="payCardNumberErr"></div>
      </div>
      <div class="pay-field-group">
        <label for="payCardHolder">Cardholder Name <span class="req">*</span></label>
        <input type="text" id="payCardHolder" maxlength="80" placeholder="Name on card" oninput="window.clearFieldErr('payCardHolderErr')">
        <div class="field-err" id="payCardHolderErr"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="pay-field-group">
          <label for="payCardExpiry">Expiry (MM/YY) <span class="req">*</span></label>
          <input type="text" id="payCardExpiry" maxlength="5" inputmode="numeric" placeholder="08/28" oninput="window.formatExpiryInput(this)">
          <div class="field-err" id="payCardExpiryErr"></div>
        </div>
        <div class="pay-field-group">
          <label for="payCardCvv">CVV <span class="req">*</span></label>
          <input type="password" id="payCardCvv" maxlength="4" inputmode="numeric" placeholder="123" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,4);window.clearFieldErr('payCardCvvErr')">
          <div class="field-err" id="payCardCvvErr"></div>
        </div>
      </div>`;
  }
}

window.clearFieldErr = function(id) {
  const el = document.getElementById(id);
  if (el) el.textContent = '';
};

window.formatCardInput = function(el) {
  const digits = el.value.replace(/\D/g, '').slice(0, 19);
  el.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  const tag = document.getElementById('cardBrandTag');
  if (tag) tag.textContent = detectCardBrand(digits);
  window.clearFieldErr('payCardNumberErr');
};

window.formatExpiryInput = function(el) {
  let d = el.value.replace(/\D/g, '').slice(0, 4);
  if (d.length >= 3) d = d.slice(0, 2) + '/' + d.slice(2);
  el.value = d;
  window.clearFieldErr('payCardExpiryErr');
};

function renderBankOptions(query) {
  const dd = document.getElementById('payBankDropdown');
  if (!dd) return;
  const q = (query || '').trim().toLowerCase();
  const list = PK_BANKS.filter(b => !q || b.id.toLowerCase().includes(q) || b.label.toLowerCase().includes(q));
  dd.innerHTML = list.length
    ? list.map(b => `<div class="bank-opt" onmousedown="window.pickBank('${escJs(b.id)}')"><b>${esc(b.id)}</b><span>${esc(b.label)}</span></div>`).join('')
    : '<div class="bank-opt empty">No matching Pakistani bank found</div>';
}

window.openBankDropdown = function() {
  const dd = document.getElementById('payBankDropdown');
  if (dd) { renderBankOptions(document.getElementById('payBankSearch')?.value || ''); dd.style.display = 'block'; }
};
window.filterBankDropdown = function(val) {
  _payState.bankId = '';
  const hid = document.getElementById('payBankValue');
  if (hid) hid.value = '';
  renderBankOptions(val);
  const dd = document.getElementById('payBankDropdown');
  if (dd) dd.style.display = 'block';
  window.clearFieldErr('payBankErr');
};
window.pickBank = function(id) {
  const bank = PK_BANKS.find(b => b.id === id);
  if (!bank) return;
  _payState.bankId = bank.id;
  const inp = document.getElementById('payBankSearch');
  const hid = document.getElementById('payBankValue');
  const dd  = document.getElementById('payBankDropdown');
  const hint = document.getElementById('payBankHint');
  if (inp) inp.value = bank.label;
  if (hid) hid.value = bank.id;
  if (dd) dd.style.display = 'none';
  if (hint) {
    const rng = bank.min === bank.max ? `${bank.min} digits` : `${bank.min}–${bank.max} digits`;
    hint.textContent = `${bank.id}: Domestic account (${rng}) or 24-character PK IBAN.`;
  }
  window.clearFieldErr('payBankErr');
};

document.addEventListener('click', e => {
  const wrap = document.getElementById('bankSelectWrap');
  const dd   = document.getElementById('payBankDropdown');
  if (dd && wrap && !wrap.contains(e.target)) dd.style.display = 'none';
});

function validateCheckoutClient(method) {
  const payload = { method };
  let ok = true;
  const setErr = (id, msg) => { const el = document.getElementById(id); if (el) el.textContent = msg; ok = false; };

  if (method === 'jazzcash' || method === 'easypaisa') {
    const mobile = (document.getElementById('payMobile')?.value || '').replace(/[\s-]+/g, '');
    if (!/^03\d{9}$/.test(mobile)) {
      setErr('payMobileErr', 'Enter a valid 11-digit Pakistani mobile number starting with 03 (e.g. 03001234567).');
    }
    payload.mobile = mobile;
  } else if (method === 'bank') {
    const bankName = document.getElementById('payBankValue')?.value || _payState.bankId || '';
    const holder   = (document.getElementById('payBankHolder')?.value || '').trim();
    const acct     = (document.getElementById('payBankAccount')?.value || '').replace(/[\s-]+/g, '').toUpperCase();
    const bankObj  = PK_BANKS.find(b => b.id === bankName);
    if (!bankObj) setErr('payBankErr', 'Please select a Pakistani bank from the list.');
    if (holder.length < 3 || !/^[A-Za-z.'\-\s]+$/.test(holder)) setErr('payBankHolderErr', 'Enter a valid account holder name (letters and spaces, 3–80 chars).');
    if (!acct) {
      setErr('payBankAccountErr', 'Account number or IBAN is required.');
    } else if (acct.startsWith('PK')) {
      if (!/^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(acct)) {
        setErr('payBankAccountErr', 'Pakistani IBAN must be exactly 24 alphanumeric characters starting with PK.');
      }
    } else if (!/^\d+$/.test(acct)) {
      setErr('payBankAccountErr', 'Domestic account number must be numeric, or enter a 24-character PK IBAN.');
    } else if (bankObj && (acct.length < bankObj.min || acct.length > bankObj.max)) {
      const rng = bankObj.min === bankObj.max ? `${bankObj.min} digits` : `${bankObj.min}–${bankObj.max} digits`;
      setErr('payBankAccountErr', `${bankObj.id} domestic account numbers must be ${rng}.`);
    }
    payload.bankName = bankName;
    payload.accountHolder = holder;
    payload.accountNumber = acct;
  } else if (method === 'card') {
    const num    = (document.getElementById('payCardNumber')?.value || '').replace(/[\s-]+/g, '');
    const holder = (document.getElementById('payCardHolder')?.value || '').trim();
    const expiry = (document.getElementById('payCardExpiry')?.value || '').trim();
    const cvv    = (document.getElementById('payCardCvv')?.value || '').trim();
    if (!luhnCheck(num)) setErr('payCardNumberErr', 'Enter a valid 13–19 digit card number.');
    if (holder.length < 3 || !/^[A-Za-z.'\-\s]+$/.test(holder)) setErr('payCardHolderErr', 'Enter cardholder name (letters and spaces, 3–80 chars).');
    const em = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
    if (!em) {
      setErr('payCardExpiryErr', 'Use MM/YY format (e.g. 08/28).');
    } else {
      const expY = 2000 + parseInt(em[2], 10), expM = parseInt(em[1], 10);
      const now = new Date();
      if (expY < now.getFullYear() || (expY === now.getFullYear() && expM < now.getMonth() + 1)) {
        setErr('payCardExpiryErr', 'This card has expired.');
      }
    }
    if (!/^\d{3,4}$/.test(cvv)) setErr('payCardCvvErr', 'CVV must be 3 or 4 digits.');
    payload.cardNumber = num;
    payload.cardHolder = holder;
    payload.expiry = expiry;
    payload.cvv = cvv;
  }
  return { ok, payload };
}

window.submitCheckoutPayment = async function(bookingId, forceFail) {
  const method = _payState.method || document.querySelector('input[name="payMethod"]:checked')?.value || 'jazzcash';
  const errBox = document.getElementById('payFormError');
  if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }

  const { ok, payload } = validateCheckoutClient(method);
  if (!ok) return;

  const btn = document.getElementById('paySubmitBtn');
  const failBtn = document.getElementById('payFailTestBtn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing Payment…'; }
  if (failBtn) failBtn.disabled = true;

  try {
    const init = await api.post('/payment/initiate', Object.assign({ bookingId }, payload));
    const simulateFail = !!(forceFail || init.testFailHint);
    const res = await api.post('/payment/confirm', {
      escrowId: init.escrowId,
      confirmToken: init.confirmToken,
      simulateFail,
    });

    await syncState();

    if (res.failed || res.ok === false) {
      showPaymentOutcomeScreen(bookingId, {
        success: false,
        transactionId: res.transactionId,
        amount: init.amount,
        method,
        maskedAccount: init.maskedAccount,
        error: res.error || 'Payment declined.',
      });
      showToast('Payment failed — you can retry with another method.', true);
      return;
    }

    showToast('Payment confirmed and secured in escrow.');
    showPaymentOutcomeScreen(bookingId, {
      success: true,
      transactionId: res.transactionId,
      receiptNo: res.receiptNo,
      amount: init.amount,
      method,
      maskedAccount: res.maskedAccount || init.maskedAccount,
      paidAt: res.paidAt,
    });
  } catch (err) {
    const fieldMap = {
      mobile: 'payMobileErr', bankName: 'payBankErr', accountHolder: 'payBankHolderErr', accountNumber: 'payBankAccountErr',
      cardNumber: 'payCardNumberErr', cardHolder: 'payCardHolderErr', expiry: 'payCardExpiryErr', cvv: 'payCardCvvErr',
    };
    if (err.fields) {
      Object.keys(err.fields).forEach(k => {
        const el = document.getElementById(fieldMap[k]);
        if (el) el.textContent = err.fields[k];
      });
    }
    if (errBox) { errBox.textContent = err.message || 'Payment could not be processed.'; errBox.style.display = 'block'; }
    if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
    if (failBtn) failBtn.disabled = false;
  }
};

function showPaymentOutcomeScreen(bookingId, info) {
  const mc = document.getElementById('mainContent');
  if (!mc) return;
  if (!info.success) {
    mc.innerHTML = `<div class="view-inner" style="max-width:560px;">
      <div class="card outcome-card failed">
        <div class="outcome-icon danger"><i class="fas fa-circle-xmark"></i></div>
        <h2>Payment Failed</h2>
        <p style="color:var(--text-dim);margin:6px 0 16px;">${esc(info.error)}</p>
        <div class="outcome-meta">
          <div><span>Transaction ID</span><b>${esc(info.transactionId || '—')}</b></div>
          <div><span>Payment Method</span><b>${esc(payMethodLabel(info.method))}</b></div>
          <div><span>Account</span><b>${esc(info.maskedAccount || '—')}</b></div>
          <div><span>Amount</span><b>${money(info.amount)}</b></div>
          <div><span>Status</span><span>${escrowBadge('failed')}</span></div>
        </div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px;">
          <button class="primary" style="width:auto;padding:10px 20px;" onclick="window._payNav={bookingId:${bookingId}};window.navigate('payment')"><i class="fas fa-rotate-right"></i> Retry Payment</button>
          <button class="secondary" style="width:auto;padding:10px 20px;" onclick="window.navigate('payments')">My Payments</button>
        </div>
      </div>
    </div>`;
    return;
  }

  mc.innerHTML = `<div class="view-inner" style="max-width:580px;">
    <div class="card outcome-card success">
      <div class="outcome-icon ok"><i class="fas fa-circle-check"></i></div>
      <h2>Payment Held in Escrow</h2>
      <p style="color:var(--text-dim);margin:6px 0 16px;">Your payment has been secured in DastyabPlus Escrow. Funds will be released to the provider once you approve the completed service.</p>
      <div class="outcome-meta">
        <div><span>Transaction ID</span><b>${esc(info.transactionId)}</b></div>
        <div><span>Receipt Number</span><b>${esc(info.receiptNo || '—')}</b></div>
        <div><span>Payment Method</span><b>${esc(payMethodLabel(info.method))}</b></div>
        <div><span>Account / Card</span><b>${esc(info.maskedAccount || '—')}</b></div>
        <div><span>Amount Paid</span><b style="color:var(--accent);">${money(info.amount)}</b></div>
        <div><span>Date</span><b>${fmtTs(info.paidAt)}</b></div>
        <div><span>Escrow Status</span><span>${escrowBadge('in_escrow')}</span></div>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px;">
        <button class="primary" style="width:auto;padding:10px 18px;" onclick="window.openPaymentReceipt(${bookingId})"><i class="fas fa-receipt"></i> View & Print Receipt</button>
        <button class="secondary" style="width:auto;padding:10px 18px;" onclick="window.viewEscrow(${bookingId})"><i class="fas fa-shield-halved"></i> Escrow Timeline</button>
        <button class="secondary" style="width:auto;padding:10px 18px;" onclick="window.navigate('payments')">Payment History</button>
      </div>
    </div>
  </div>`;
}

// ── Branded Receipt Modal ────────────────────────────────────────────────────
window.openPaymentReceipt = async function(bookingId) {
  try {
    const r = await api.get('/payment/receipt?bookingId=' + bookingId);
    const html = `
      <div class="dp-receipt" id="printableReceipt">
        <div class="rcp-head">
          <div>
            <div class="rcp-brand">DastyabPlus<span>.pk</span></div>
            <div class="rcp-sub">Official Escrow Payment Receipt</div>
          </div>
          <div style="text-align:right;">
            <div class="rcp-no">${esc(r.receiptNo)}</div>
            <div class="rcp-date">${fmtTs(r.issuedAt)}</div>
          </div>
        </div>
        <div class="rcp-status-bar">
          <span>Transaction ID: <b>${esc(r.transactionId)}</b></span>
          ${escrowBadge(r.status)}
        </div>
        <div class="rcp-grid">
          <div><small>Customer</small><b>${esc(r.customerName)}</b><div>${esc(r.customerEmail)}</div></div>
          <div><small>Service Provider</small><b>${esc(r.providerName)}</b><div>Order #${r.bookingId}</div></div>
          <div><small>Service</small><b>${esc(r.service)}</b><div>Scheduled: ${esc(r.bookingDate)}</div></div>
          <div><small>Payment Method</small><b>${esc(payMethodLabel(r.method))}</b><div>${esc(r.maskedAccount || r.bankName || '—')}</div></div>
        </div>
        <div class="rcp-totals">
          <div><span>Service Fee</span><span>${money(r.basePrice)}</span></div>
          ${r.urgentFee > 0 ? `<div><span>Urgent Priority Fee</span><span>${money(r.urgentFee)}</span></div>` : ''}
          <div class="rcp-grand"><span>Total Paid</span><span>${money(r.amount)}</span></div>
        </div>
        <div class="rcp-foot">
          <div><i class="fas fa-shield-halved"></i> Protected by DastyabPlus Escrow</div>
          <div style="display:flex;gap:8px;" class="no-print">
            <button class="primary" style="width:auto;padding:8px 16px;min-height:auto;" onclick="window.print()"><i class="fas fa-print"></i> Print / Save PDF</button>
            <button class="secondary" style="width:auto;padding:8px 14px;min-height:auto;" onclick="document.getElementById('dpReceiptModal').remove()">Close</button>
          </div>
        </div>
      </div>`;
    let mod = document.getElementById('dpReceiptModal');
    if (!mod) {
      mod = document.createElement('div');
      mod.id = 'dpReceiptModal';
      mod.className = 'modal show';
      document.body.appendChild(mod);
    } else {
      mod.classList.add('show');
    }
    mod.innerHTML = `<div class="modal-box" style="max-width:620px;padding:0;overflow:hidden;">${html}</div>`;
  } catch (err) {
    showToast(err.message || 'Could not load receipt.', true);
  }
};

// ── Escrow Status (Customer) ─────────────────────────────────────────────────
window.renderEscrowStatus = function(booking) {
  const ep = booking._escrow || {};
  const isDelivered  = booking.status === 'delivered';
  const canApprove   = isDelivered && ep.status === 'delivered' && !ep.dispute;
  const canDispute   = ['in_escrow', 'delivered'].includes(ep.status);
  const canRefundReq = ['in_escrow', 'delivered', 'on_hold'].includes(ep.status);
  const autoDate     = ep.autoApproveAt ? new Date(ep.autoApproveAt * 1000).toLocaleDateString('en-PK') : null;

  return `<div class="view-inner" style="max-width:640px;">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
      <button class="secondary" style="width:auto;padding:7px 12px;min-height:auto;" onclick="window.navigate('payments')"><i class="fas fa-arrow-left"></i> Back</button>
      <div class="view-title" style="margin:0;"><i class="fas fa-shield-halved"></i> Escrow — Order #${booking.id}</div>
    </div>
    <div class="card" style="margin-bottom:16px;">
      <div class="item-row"><b>${esc(booking.skill)}</b>${escrowBadge(ep.status || 'pending_payment')}</div>
      <div class="item-meta"><i class="fas fa-user"></i> ${esc(booking.name)} &nbsp;•&nbsp; <i class="fas fa-calendar"></i> ${esc(booking.date)}</div>
      <div class="item-meta" style="margin-top:6px;">
        TXN: <b>${esc(ep.transactionId || '—')}</b>
        ${ep.maskedAccount ? ` &nbsp;•&nbsp; ${esc(payMethodLabel(ep.method))} (${esc(ep.maskedAccount)})` : ''}
      </div>
    </div>
    <div class="stats-grid" style="margin-bottom:16px;">
      <div class="stat-card"><div class="stat-icon"><i class="fas fa-receipt"></i></div><h3>Amount</h3><div class="number">${money(ep.amount || booking.total)}</div></div>
      <div class="stat-card"><div class="stat-icon"><i class="fas fa-lock"></i></div><h3>Escrow Status</h3><div class="number" style="font-size:var(--fs-sm);">${esc(ESCROW_STATUS_LABELS[ep.status]?.label || 'Pending')}</div></div>
    </div>
    <div class="timeline">
      ${tlStep('Payment Received', ep.paidAt, 'fa-credit-card', ep.paidAt)}
      ${tlStep('Work Delivered', ep.deliveredAt, 'fa-box-open', ep.deliveredAt)}
      ${tlStep('Approval' + (ep.approvedAt ? '' : autoDate ? ` (auto ${autoDate})` : ''), ep.approvedAt, 'fa-thumbs-up', ep.approvedAt)}
      ${tlStep('Released to Provider', ep.releasedAt, 'fa-money-bill-wave', ep.releasedAt)}
    </div>
    ${ep.receiptNo ? `<div style="margin:10px 0;"><button class="secondary" style="width:auto;padding:8px 14px;min-height:auto;" onclick="window.openPaymentReceipt(${booking.id})"><i class="fas fa-receipt"></i> View Receipt (${esc(ep.receiptNo)})</button></div>` : ''}
    ${ep.status === 'refund_pending' ? `<div class="alert alert-info" style="margin-top:10px;"><i class="fas fa-hourglass-half"></i> Refund Pending Review: ${esc(ep.refundReason || '')}</div>` : ''}
    ${ep.refundRejectedReason ? `<div class="alert alert-danger" style="margin-top:10px;"><i class="fas fa-info-circle"></i> Previous refund request declined: ${esc(ep.refundRejectedReason)}</div>` : ''}
    ${ep.dispute ? `<div class="alert alert-danger" style="margin-top:12px;"><i class="fas fa-exclamation-triangle"></i> Dispute open: ${esc(ep.dispute.reason)}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
      ${canApprove ? `<button class="success" style="flex:1;" onclick="window.approveDelivery(${booking.id})"><i class="fas fa-thumbs-up"></i> Approve & Release Payment</button>` : ''}
      ${canRefundReq ? `<button class="secondary" style="width:auto;padding:10px 16px;" onclick="window.requestRefund(${booking.id})"><i class="fas fa-undo"></i> Request Refund</button>` : ''}
      ${canDispute && !ep.dispute ? `<button class="danger" style="width:auto;padding:10px 16px;background:transparent;border:1px solid var(--danger);color:var(--danger);" onclick="window.openDisputeModal(${booking.id})"><i class="fas fa-flag"></i> Raise Dispute</button>` : ''}
    </div>
  </div>`;
};

function tlStep(label, ts, icon, done) {
  const cl = done ? 'tl-done' : 'tl-pending';
  return `<div class="tl-step ${cl}"><i class="fas ${icon}"></i><div><b>${label}</b>${ts ? `<div class="item-meta">${fmtTs(ts)}</div>` : ''}</div></div>`;
}

window.approveDelivery = async function(bookingId) {
  if (!confirm('Approve work and release payment to the provider? This cannot be undone.')) return;
  try {
    await api.post('/payment/approve', { bookingId });
    showToast('Payment released to provider.');
    await syncState();
    navigate('bookings');
  } catch (err) {
    showToast(err.message || 'Could not approve delivery.', true);
  }
};

window.requestRefund = async function(bookingId) {
  const reason = prompt('Please enter the reason for your refund request (min 10 characters):');
  if (reason === null) return;
  if (reason.trim().length < 10) { showToast('Refund reason must be at least 10 characters.', true); return; }
  try {
    await api.post('/payment/refund-request', { bookingId, reason: reason.trim() });
    showToast('Refund request submitted for admin approval.');
    await syncState();
    navigate('payments');
  } catch (err) {
    showToast(err.message || 'Could not submit refund request.', true);
  }
};

window.openDisputeModal = function(bookingId) {
  const reason = prompt('Briefly describe your dispute (min 10 characters):');
  if (!reason || reason.trim().length < 10) { showToast('Please provide a reason (min 10 chars).', true); return; }
  window.submitDispute(bookingId, reason.trim());
};
window.submitDispute = async function(bookingId, reason) {
  try {
    await api.post('/payment/dispute', { bookingId, reason });
    showToast('Dispute filed. Admin will review within 48 hours.');
    await syncState();
    navigate('bookings');
  } catch (err) {
    showToast(err.message || 'Could not submit dispute.', true);
  }
};

// ── Provider: Mark as Delivered ──────────────────────────────────────────────
window.markDelivered = async function(bookingId) {
  const note = prompt('Add a delivery note for the customer (optional):');
  if (note === null) return;
  try {
    await api.post('/payment/deliver', { bookingId, note });
    showToast('Order marked as delivered. Customer has 3 days to approve.');
    await syncState();
    navigate('jobs');
  } catch (err) {
    showToast(err.message || 'Could not mark order as delivered.', true);
  }
};

// ── Provider Wallet & Escrow History ─────────────────────────────────────────
window.renderProviderWalletView = function() {
  const mc = document.getElementById('mainContent');
  if (!mc) return;
  mc.innerHTML = '<div class="view-inner"><div class="empty-state"><i class="fas fa-spinner fa-spin"></i> Loading wallet…</div></div>';
  window.renderProviderWallet().then(html => { mc.innerHTML = html; });
};

window.renderProviderWallet = async function() {
  let res, wd;
  try {
    [res, wd] = await Promise.all([api.get('/wallet'), api.get('/wallet/withdrawals')]);
  } catch (err) {
    return `<div class="view-inner"><div class="view-title">Wallet</div><div class="alert alert-danger">${esc(err.message || 'Could not load wallet')}</div></div>`;
  }

  return `<div class="view-inner">
    <div class="view-title"><i class="fas fa-wallet"></i> Provider Wallet & Escrow</div>
    <div class="view-sub">Track pending escrow funds, released earnings, and request payouts.</div>
    <div class="stats-grid" style="margin-bottom:20px;">
      <div class="stat-card"><div class="stat-icon"><i class="fas fa-coins"></i></div><h3>Available Balance</h3><div class="number">${money(res.balance)}</div></div>
      <div class="stat-card"><div class="stat-icon"><i class="fas fa-lock"></i></div><h3>Held in Escrow</h3><div class="number">${money(res.escrowHold)}</div></div>
      <div class="stat-card"><div class="stat-icon"><i class="fas fa-chart-line"></i></div><h3>Total Earned</h3><div class="number">${money(res.totalEarned)}</div></div>
    </div>

    <div class="section-head"><h3>Request Withdrawal</h3></div>
    <div class="card" style="margin-bottom:20px;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
        <div>
          <label>Withdrawal Method</label>
          <select id="wdMethod" onchange="window.onWdMethodChange()">
            <option value="jazzcash">JazzCash</option>
            <option value="easypaisa">Easypaisa</option>
            <option value="bank">Bank Transfer</option>
          </select>
        </div>
        <div>
          <label>Amount (Rs)</label>
          <input type="number" id="wdAmount" placeholder="Min Rs 100" min="100" value="${Math.max(100, res.balance)}">
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
        <div>
          <label id="wdAccountLabel">Mobile Number (03XXXXXXXXX)</label>
          <input type="text" id="wdAccountNo" placeholder="03001234567">
        </div>
        <div>
          <label>Account Holder Name</label>
          <input type="text" id="wdAccountName" placeholder="Your full name">
        </div>
      </div>
      <button class="primary" style="width:auto;padding:10px 20px;" onclick="window.requestWithdrawal()"><i class="fas fa-paper-plane"></i> Request Withdrawal</button>
    </div>

    <div class="section-head"><h3>Escrow Orders</h3></div>
    ${(res.escrows || []).length ? res.escrows.map(ep => `
      <div class="item" style="margin-bottom:10px;">
        <div class="item-row">
          <b>Order #${ep.bookingId} — ${esc(ep.skill)}</b>
          <span class="item-price">${money(ep.providerShare)}</span>
        </div>
        <div class="item-meta">
          Customer: ${esc(ep.customerName)} &nbsp;•&nbsp; TXN: <b>${esc(ep.transactionId)}</b> &nbsp;•&nbsp; ${esc(payMethodLabel(ep.method))} &nbsp;•&nbsp; ${escrowBadge(ep.status)}
        </div>
        <div class="item-meta" style="margin-top:4px;">
          Gross: ${money(ep.amount)} &nbsp;•&nbsp; Platform Fee: ${money(ep.commission)} &nbsp;•&nbsp; Net Share: <b>${money(ep.providerShare)}</b>
          ${ep.releasedAt ? ` &nbsp;•&nbsp; Released: ${fmtTs(ep.releasedAt)}` : ''}
        </div>
      </div>`).join('') : '<div class="empty-state"><i class="fas fa-lock"></i> No escrow orders yet.</div>'}

    <div class="section-head" style="margin-top:18px;"><h3>Withdrawal History</h3></div>
    ${(wd.withdrawals || []).length ? wd.withdrawals.map(w => `
      <div class="item ${w.status}" style="margin-bottom:10px;">
        <div class="item-row"><b>${payMethodLabel(w.method)}</b><span class="item-price">${money(w.amount)}</span></div>
        <div class="item-meta">
          Account: ${esc(w.accountNo)} &nbsp;•&nbsp; ${fmtTs(w.date)}
          &nbsp;•&nbsp; <span class="badge ${w.status === 'approved' ? 'badge-success' : w.status === 'rejected' ? 'badge-danger' : 'badge-warn'}">${esc(w.status)}</span>
          ${w.ref ? `&nbsp;•&nbsp; Ref: ${esc(w.ref)}` : ''}
        </div>
      </div>`).join('') : '<div class="empty-state"><i class="fas fa-history"></i> No withdrawals yet.</div>'}

    <div class="section-head" style="margin-top:18px;"><h3>Transaction History</h3></div>
    ${(res.recent || []).length ? res.recent.map(t => `
      <div class="item" style="margin-bottom:10px;">
        <div class="item-row"><b>${esc(t.type.toUpperCase())} ${t.skill ? '— ' + esc(t.skill) : ''}</b><span class="item-price">${money(t.amount)}</span></div>
        <div class="item-meta">${esc(t.note || '')} &nbsp;•&nbsp; ${fmtTs(t.date)} &nbsp;•&nbsp; Ref: <b>${esc(t.ref || '')}</b> &nbsp;•&nbsp; Status: <b>${esc(t.status)}</b></div>
      </div>`).join('') : '<div class="empty-state"><i class="fas fa-receipt"></i> No transactions yet.</div>'}
  </div>`;
};

window.onWdMethodChange = function() {
  const m = document.getElementById('wdMethod')?.value;
  const lbl = document.getElementById('wdAccountLabel');
  const inp = document.getElementById('wdAccountNo');
  if (!lbl || !inp) return;
  lbl.textContent = m === 'bank' ? 'IBAN (PK...) or Account No' : 'Mobile Number (03XXXXXXXXX)';
  inp.placeholder = m === 'bank' ? 'PK36SCBL0000001123456702' : '03001234567';
};

window.requestWithdrawal = async function() {
  const method      = document.getElementById('wdMethod')?.value;
  const amount      = parseInt(document.getElementById('wdAmount')?.value || '0', 10);
  const accountNo   = (document.getElementById('wdAccountNo')?.value || '').trim();
  const accountName = (document.getElementById('wdAccountName')?.value || '').trim();
  if (!method || !amount || amount < 100) { showToast('Please enter a valid amount (min Rs 100).', true); return; }
  if (!accountNo) { showToast('Please enter your account number or IBAN.', true); return; }
  if (!accountName) { showToast('Please enter the account holder name.', true); return; }
  try {
    const res = await api.post('/wallet/withdraw', { method, amount, accountNo, accountName });
    showToast(`Withdrawal request submitted! New balance: ${money(res.newBalance)}`);
    window.renderProviderWalletView();
  } catch (err) {
    showToast(err.message || 'Could not submit withdrawal.', true);
  }
};
