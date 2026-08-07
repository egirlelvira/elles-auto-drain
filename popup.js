// Popup UI -> sends start/stop commands to content script on active tab
document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('start');
  const stopBtn = document.getElementById('stop');
  const statusEl = document.getElementById('status');

  function getOptions() {
    return {
      interval: Number(document.getElementById('interval').value) || 5000,
      maxGifts: Number(document.getElementById('maxGifts').value) || 10,
      giftSelector: document.getElementById('giftSelector').value.trim() || '.gift-item',
      priceSelector: document.getElementById('priceSelector').value.trim() || '.price',
      buySelector: document.getElementById('buySelector').value.trim() || '.buy-btn',
      declineSelector: document.getElementById('declineSelector').value.trim() || '.card-error'
    };
  }

  async function sendToActiveTab(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      statusEl.textContent = 'No active tab';
      return;
    }
    await chrome.tabs.sendMessage(tab.id, message);
  }

  startBtn.addEventListener('click', async () => {
    const opts = getOptions();
    statusEl.textContent = 'Starting...';
    startBtn.disabled = true;
    stopBtn.disabled = false;
    await sendToActiveTab({ action: 'start', options: opts });
  });

  stopBtn.addEventListener('click', async () => {
    statusEl.textContent = 'Stopping...';
    startBtn.disabled = false;
    stopBtn.disabled = true;
    await sendToActiveTab({ action: 'stop' });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'status') {
      statusEl.textContent = msg.text;
      if (msg.running === false) {
        startBtn.disabled = false;
        stopBtn.disabled = true;
      }
    }
  });
});
