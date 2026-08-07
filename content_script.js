// Content script that performs the automated purchases.
// Receives messages {action: 'start', options} or {action:'stop'} from popup.
(() => {
  let running = false;
  let purchases = 0;
  let opts = {};
  let loopHandle = null;

  function sendStatus(text, runningState = running) {
    chrome.runtime.sendMessage({ type: 'status', text, running: runningState });
  }

  function parsePrice(text){
    if (!text) return Infinity;
    // naive currency parse: remove non-digits and period, then parse
    const cleaned = text.replace(/[^\d.,]/g, '').replace(',', '.');
    const m = cleaned.match(/[\d.]+/);
    return m ? parseFloat(m[0]) : Infinity;
  }

  function findGifts() {
    const nodes = Array.from(document.querySelectorAll(opts.giftSelector || '.gift-item'));
    const list = nodes.map((el, idx) => {
      // find price inside element
      const priceEl = el.querySelector(opts.priceSelector) || el;
      const pText = priceEl ? priceEl.innerText || priceEl.textContent : '';
      const price = parsePrice(pText);
      return { el, price, idx };
    });
    // sort ascending
    list.sort((a,b) => a.price - b.price);
    return list;
  }

  async function safeClick(el) {
    if (!el) return false;
    try {
      el.scrollIntoView({behavior:'smooth', block:'center'});
      el.click();
      return true;
    } catch (e) {
      console.warn('click failed', e);
      return false;
    }
  }

  function detectDecline() {
    if (!opts.declineSelector) return false;
    try {
      const d = document.querySelector(opts.declineSelector);
      if (d) {
        const txt = (d.innerText || d.textContent || '').toLowerCase();
        if (txt.length > 0) return true;
      }
      // fallback: look for common decline words in page
      const whole = document.body.innerText.toLowerCase();
      if (whole.includes('card declined') || whole.includes('declined') || whole.includes('payment failed')) return true;
    } catch (e) {}
    return false;
  }

  async function runLoop() {
    sendStatus('Running... purchases: ' + purchases, true);
    const gifts = findGifts();
    if (gifts.length === 0) {
      sendStatus('No gifts found with selector: ' + opts.giftSelector, false);
      running = false;
      return;
    }

    // pick next gift in ascending price order; if we run out of unique gifts,
    // keep picking the most expensive available (or last item)
    let targetIdx = purchases < gifts.length ? purchases : (gifts.length - 1);
    const target = gifts[targetIdx];

    if (!target) {
      sendStatus('No target gift found', false);
      running = false;
      return;
    }

    // find buy button inside the target node
    const buyBtn = target.el.querySelector(opts.buySelector) || target.el.querySelector('button') || target.el;
    sendStatus(`Clicking gift price ${target.price} (item ${target.idx})...`);
    const clicked = await safeClick(buyBtn);
    if (!clicked) {
      sendStatus('Failed to click buy button. Stopping.', false);
      running = false;
      return;
    }

    purchases += 1;

    // wait a bit for the site to process (some flows open modals)
    await new Promise(r => setTimeout(r, Math.max(1200, (opts.interval || 5000) / 2)));

    // Try to auto-confirm common modal confirm buttons if present
    // naive search for confirm buttons
    try {
      const possible = Array.from(document.querySelectorAll('button'));
      const confirmBtn = possible.find(b => /confirm|pay|send|buy/i.test(b.innerText));
      if (confirmBtn) {
        await safeClick(confirmBtn);
      }
    } catch (e) { /* ignore */ }

    // wait remaining interval
    await new Promise(r => setTimeout(r, opts.interval || 5000));

    // check for decline
    if (detectDecline()) {
      sendStatus('Card declined or payment error detected — stopping.', false);
      running = false;
      return;
    }

    if (purchases >= (opts.maxGifts || 10)) {
      sendStatus(`Finished: reached max purchases (${opts.maxGifts}).`, false);
      running = false;
      return;
    }

    // continue loop
    if (running) {
      loopHandle = setTimeout(runLoop, 200); // small delay before recalculating gifts
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'start') {
      if (running) {
        sendStatus('Already running', true);
        return;
      }
      opts = message.options || {};
      purchases = 0;
      running = true;
      sendStatus('Starting...', true);
      runLoop();
    } else if (message.action === 'stop') {
      running = false;
      if (loopHandle) {
        clearTimeout(loopHandle);
        loopHandle = null;
      }
      sendStatus('Stopped by user', false);
    }
  });

  // helper so popup can query basic live status (if needed)
  // initial status broadcast
  sendStatus('Idle', false);
})();
