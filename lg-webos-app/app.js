/* Yalla Arabi LG webOS TV Receiver — Pure Vanilla ES5/ES6 (Zero React, Zero ais-dev dependency) */
(function () {
  'use strict';

  var PAIR_CODE_KEY = 'ya_tv_pair_code_v1';
  var SIGNAL_URL_KEY = 'ya_tv_signal_url_v1';
  var HEARTBEAT_TIMEOUT_MS = 7000;
  var HEARTBEAT_INTERVAL_MS = 3000;

  var videoEl = document.getElementById('remoteVideo');
  var pairingView = document.getElementById('pairingView');
  var pairCodeText = document.getElementById('pairCodeText');
  var qrCanvas = document.getElementById('qrCanvas');
  var regenCodeBtn = document.getElementById('regenCodeBtn');
  var signalForm = document.getElementById('signalForm');
  var signalUrlInput = document.getElementById('signalUrlInput');
  var connectBtn = document.getElementById('connectBtn');
  var disconnectBtn = document.getElementById('disconnectBtn');
  var pairErrorBox = document.getElementById('pairErrorBox');
  var connStatusText = document.getElementById('connStatusText');
  var gamepadStatusText = document.getElementById('gamepadStatusText');
  var subtitleOverlay = document.getElementById('subtitleOverlay');
  var subArabic = document.getElementById('subArabic');
  var subOriginal = document.getElementById('subOriginal');
  var controlsPanel = document.getElementById('controlsPanel');
  var toggleControlsBtn = document.getElementById('toggleControlsBtn');
  var toggleOriginalBtn = document.getElementById('toggleOriginalBtn');
  var toggleMuteBtn = document.getElementById('toggleMuteBtn');
  var backToPairBtn = document.getElementById('backToPairBtn');

  var state = {
    code: loadOrCreateCode(),
    ws: null,
    pc: null,
    dc: null,
    connected: false,
    paired: false,
    peerConnected: false,
    hasVideoTrack: false,
    hasVideoFrame: false,
    lastHeartbeatAt: 0,
    showOriginal: false,
    subtitleSize: 'xlarge',
    subtitlePos: 'bottom',
    heartbeatTimer: null,
    pendingIceCandidates: [],
    lastGamepadConnected: null,
    gamepadTimer: null
  };

  function generateCode() {
    var num = Math.floor(100000 + Math.random() * 900000);
    return String(num);
  }

  function loadOrCreateCode() {
    try {
      var saved = window.sessionStorage.getItem(PAIR_CODE_KEY);
      if (saved && /^\d{6}$/.test(saved)) {
        return saved;
      }
    } catch (e) {}
    var fresh = generateCode();
    try {
      window.sessionStorage.setItem(PAIR_CODE_KEY, fresh);
    } catch (e) {}
    return fresh;
  }

  function setStatus(label, kind) {
    connStatusText.textContent = label;
    connStatusText.className = 'conn-status ' + kind;
  }

  function showError(message) {
    if (!message) {
      pairErrorBox.hidden = true;
      pairErrorBox.textContent = '';
      return;
    }
    pairErrorBox.textContent = message;
    pairErrorBox.hidden = false;
  }

  function buildPairingPayload() {
    var signal = (signalUrlInput.value || '').trim();
    return JSON.stringify({
      app: 'yalla-arabi',
      target: 'lg-webos',
      code: state.code,
      signal: signal || null
    });
  }

  function renderQrFallbackMatrix(canvas, text) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var size = canvas.width;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0B0F0E';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('QR غير متاح', size / 2, size / 2 - 12);
    ctx.font = '14px sans-serif';
    ctx.fillText('أدخل العنوان والرمز يدوياً', size / 2, size / 2 + 18);
  }

  function renderQr() {
    var payload = buildPairingPayload();
    if (window.QRCode && typeof window.QRCode.toCanvas === 'function') {
      window.QRCode.toCanvas(
        qrCanvas,
        payload,
        {
          width: 240,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0B0F0E', light: '#FFFFFF' }
        },
        function (err) {
          if (err) renderQrFallbackMatrix(qrCanvas, payload);
        }
      );
    } else {
      renderQrFallbackMatrix(qrCanvas, payload);
    }
  }

  function applySubtitle(msg) {
    if (!msg || !state.connected) {
      subtitleOverlay.hidden = true;
      return;
    }
    var arabic = typeof msg.arabic === 'string' ? msg.arabic : (typeof msg.filteredArabic === 'string' ? msg.filteredArabic : '');
    var original = typeof msg.original === 'string' ? msg.original : (typeof msg.rawText === 'string' ? msg.rawText : '');
    if (!arabic) {
      subtitleOverlay.hidden = true;
      return;
    }
    subArabic.textContent = arabic;
    if (state.showOriginal && original) {
      subOriginal.textContent = original;
      subOriginal.hidden = false;
    } else {
      subOriginal.hidden = true;
    }
    subtitleOverlay.hidden = false;
  }

  function applySubtitleSettings(msg) {
    if (!msg) return;
    if (msg.fontScale === 'large' || msg.fontScale === 'xlarge' || msg.fontScale === 'giant') {
      state.subtitleSize = msg.fontScale;
    }
    if (msg.position === 'top' || msg.position === 'center' || msg.position === 'bottom') {
      state.subtitlePos = msg.position;
    }
    if (typeof msg.showOriginal === 'boolean') state.showOriginal = msg.showOriginal;
    subOriginal.hidden = !state.showOriginal || !subOriginal.textContent;
    var alpha = Number(msg.backgroundAlpha);
    if (isFinite(alpha)) {
      alpha = Math.max(0, Math.min(1, alpha));
      document.querySelector('.subtitle-box').style.backgroundColor =
        'rgba(11, 15, 14, ' + alpha + ')';
    }
    updateSubtitleClasses();
  }

  function updateSubtitleClasses() {
    subtitleOverlay.className = 'subtitle-overlay pos-' + state.subtitlePos + ' size-' + state.subtitleSize;
  }

  function markHeartbeat() {
    state.lastHeartbeatAt = Date.now();
    if (!state.connected) updatePlaybackState();
  }

  function updatePlaybackState() {
    var ready = state.peerConnected && state.hasVideoTrack &&
      state.hasVideoFrame && videoEl.videoWidth > 0;
    state.connected = ready;
    pairingView.hidden = ready;
    if (ready) {
      setStatus('بث WebRTC فعلي · ' + videoEl.videoWidth + '×' + videoEl.videoHeight, 'conn-live');
    } else {
      setStatus(
        state.paired
          ? (state.peerConnected ? 'WebRTC متصل · جارٍ انتظار أول إطار' : 'تم الاقتران · جارٍ تفاوض WebRTC')
          : 'بانتظار اقتران WebSocket فعلي',
        'conn-idle'
      );
    }
  }

  function sendJson(obj) {
    var raw = JSON.stringify(obj);
    if (state.ws && state.ws.readyState === 1) {
      try { state.ws.send(raw); } catch (e) {}
    }
  }

  function sendDataChannel(obj) {
    if (!state.dc || state.dc.readyState !== 'open') return false;
    try {
      state.dc.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  function cleanupSession(reason) {
    state.connected = false;
    state.paired = false;
    state.peerConnected = false;
    state.hasVideoTrack = false;
    state.hasVideoFrame = false;
    state.lastHeartbeatAt = 0;
    state.pendingIceCandidates = [];

    if (state.heartbeatTimer) {
      window.clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
    if (state.dc) {
      try { state.dc.close(); } catch (e) {}
      state.dc = null;
    }
    if (state.pc) {
      try { state.pc.close(); } catch (e) {}
      state.pc = null;
    }
    if (state.ws) {
      try { state.ws.close(); } catch (e) {}
      state.ws = null;
    }
    if (videoEl.srcObject) {
      videoEl.srcObject = null;
    }
    pairingView.hidden = false;
    disconnectBtn.hidden = true;
    connectBtn.disabled = false;
    subtitleOverlay.hidden = true;
    setStatus(reason || 'بانتظار اتصال حقيقي', reason ? 'conn-error' : 'conn-idle');
  }

  function handleIncomingPayload(raw) {
    var msg;
    try {
      msg = JSON.parse(String(raw));
    } catch (e) {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'heartbeat' || msg.type === 'pong' || msg.type === 'server-ready') {
      markHeartbeat();
      return;
    }
    if (msg.type === 'pair') {
      state.paired = msg.paired === true && String(msg.code || '') === state.code;
      markHeartbeat();
      updatePlaybackState();
      return;
    }
    if (msg.type === 'error') {
      showError(msg.error || 'رفض خادم Android رسالة الاقتران.');
      return;
    }
    if (msg.type === 'subtitle') {
      applySubtitle(msg);
      return;
    }
    if (msg.type === 'subtitle-settings') {
      applySubtitleSettings(msg);
      return;
    }
    if (msg.type === 'offer' && msg.sdp && state.pc) {
      markHeartbeat();
      var peer = state.pc;
      peer
        .setRemoteDescription(new window.RTCSessionDescription({ type: 'offer', sdp: msg.sdp }))
        .then(function () {
          var candidates = state.pendingIceCandidates.slice();
          state.pendingIceCandidates = [];
          return candidates.reduce(function (chain, candidate) {
            return chain.then(function () { return peer.addIceCandidate(candidate); });
          }, Promise.resolve());
        })
        .then(function () { return peer.createAnswer(); })
        .then(function (answer) { return peer.setLocalDescription(answer); })
        .then(function () {
          sendJson({
            type: 'answer',
            code: state.code,
            sdp: peer.localDescription.sdp
          });
          updatePlaybackState();
        })
        .catch(function (error) {
          showError('تعذر إتمام تفاوض WebRTC: ' + (error && error.message ? error.message : 'خطأ غير محدد'));
        });
      return;
    }
    if ((msg.type === 'ice' || msg.type === 'ice-candidate') && msg.candidate && state.pc) {
      var candidate = new window.RTCIceCandidate(msg.candidate);
      if (state.pc.remoteDescription) {
        state.pc.addIceCandidate(candidate).catch(function () {});
      } else {
        state.pendingIceCandidates.push(candidate);
      }
    }
  }

  function setupPeerConnection() {
    if (typeof window.RTCPeerConnection !== 'function') {
      showError('إصدار webOS في هذه الشاشة لا يدعم WebRTC. يرجى تحديث النظام أو استخدام جهاز Android TV.');
      return false;
    }
    var pc = new window.RTCPeerConnection({ iceServers: [] });
    state.pc = pc;

    pc.ontrack = function (event) {
      var stream = event.streams && event.streams[0]
        ? event.streams[0]
        : new window.MediaStream([event.track]);
      if (stream) {
        videoEl.srcObject = stream;
        state.hasVideoTrack = true;
        markHeartbeat();
        videoEl.play().catch(function () {});
        updatePlaybackState();
      }
    };

    pc.ondatachannel = function (event) {
      var dc = event.channel;
      state.dc = dc;
      dc.onopen = function () {
        markHeartbeat();
        pollGamepads();
      };
      dc.onmessage = function (e) {
        handleIncomingPayload(e.data);
      };
      dc.onclose = function () {
        state.dc = null;
      };
    };

    pc.onicecandidate = function (event) {
      if (event.candidate) {
        sendJson({
          type: 'ice-candidate',
          code: state.code,
          candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate
        });
      }
    };

    pc.onconnectionstatechange = function () {
      state.peerConnected = pc.connectionState === 'connected';
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected') {
        cleanupSession('انقطع اتصال WebRTC الفعلي');
        return;
      }
      updatePlaybackState();
    };
    return true;
  }

  function connectToSignalServer(url) {
    showError('');
    var trimmed = (url || '').trim();
    if (!/^wss?:\/\/.+/i.test(trimmed)) {
      showError('أدخل عنوان WebSocket صحيح يبدأ بـ ws:// أو wss:// مثل ws://192.168.1.25:8080/signal');
      return;
    }
    try {
      window.localStorage.setItem(SIGNAL_URL_KEY, trimmed);
    } catch (e) {}

    cleanupSession('');
    renderQr();
    setStatus('جاري الاتصال بخادم Android...', 'conn-idle');
    connectBtn.disabled = true;
    disconnectBtn.hidden = false;

    if (!setupPeerConnection()) {
      connectBtn.disabled = false;
      disconnectBtn.hidden = true;
      return;
    }

    var ws;
    try {
      ws = new window.WebSocket(trimmed);
    } catch (e) {
      cleanupSession('تعذر فتح WebSocket');
      showError('تحقق من عنوان الشبكة المحلية وإتاحة المنفذ من تطبيق Android.');
      return;
    }

    state.ws = ws;

    ws.onopen = function () {
      setStatus('اتصل WebSocket؛ بانتظار الاقتران وبدء البث...', 'conn-idle');
      state.lastHeartbeatAt = Date.now();
      ws.send(JSON.stringify({
        type: 'pair',
        role: 'tv',
        code: state.code,
        target: 'lg-webos',
        codecPreference: ['H264'],
        targetResolution: '1920x1080',
        targetFps: 60
      }));
      var lastPingAt = 0;
      state.heartbeatTimer = window.setInterval(function () {
        var now = Date.now();
        if (ws.readyState === 1 && now - lastPingAt >= HEARTBEAT_INTERVAL_MS) {
          ws.send(JSON.stringify({ type: 'ping', code: state.code, ts: Date.now() }));
          lastPingAt = now;
        }
        if (state.lastHeartbeatAt && now - state.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS) {
          cleanupSession('انقطعت نبضات WebSocket من Android');
        }
      }, 1000);
    };

    ws.onmessage = function (event) {
      handleIncomingPayload(event.data);
    };

    ws.onerror = function () {
      showError('لم يستجب خادم Android على العنوان المدخل. تأكد أن الجوال والتلفاز على نفس الواي فاي.');
    };

    ws.onclose = function () {
      if (state.ws === ws) {
        cleanupSession('انقطع الاتصال بخادم الإشارة');
      }
    };
  }

  videoEl.addEventListener('loadeddata', function () {
    state.hasVideoFrame = videoEl.videoWidth > 0 && videoEl.videoHeight > 0;
    updatePlaybackState();
  });
  videoEl.addEventListener('error', function () {
    state.hasVideoFrame = false;
    updatePlaybackState();
  });

  function pollGamepads() {
    if (!navigator.getGamepads) return;
    var pads = navigator.getGamepads();
    var active = null;
    var i;
    for (i = 0; i < pads.length; i += 1) {
      if (pads[i] && pads[i].connected) {
        active = pads[i];
        break;
      }
    }
    if (active) {
      gamepadStatusText.textContent = 'يد متصلة: ' + (active.id ? active.id.slice(0, 22) : 'Bluetooth');
      if (state.lastGamepadConnected !== true) {
        if (sendDataChannel({ type: 'gamepad', connected: true })) {
          state.lastGamepadConnected = true;
        }
      }
      if (state.dc && state.dc.readyState === 'open') {
        var buttons = [];
        for (i = 0; i < active.buttons.length; i += 1) {
          buttons.push(active.buttons[i] ? active.buttons[i].value : 0);
        }
        sendDataChannel({
          type: 'gamepad',
          connected: true,
          axes: active.axes ? Array.prototype.slice.call(active.axes, 0, 4) : [],
          buttons: buttons
        });
      }
    } else {
      gamepadStatusText.textContent = 'لا توجد يد بلوتوث';
      if (state.lastGamepadConnected !== false) {
        if (sendDataChannel({ type: 'gamepad', connected: false })) {
          state.lastGamepadConnected = false;
        }
      }
    }
  }

  // Wire UI handlers
  pairCodeText.textContent = state.code;
  try {
    var savedUrl = window.localStorage.getItem(SIGNAL_URL_KEY);
    if (savedUrl) signalUrlInput.value = savedUrl;
  } catch (e) {}
  renderQr();

  regenCodeBtn.addEventListener('click', function () {
    if (state.ws) cleanupSession('تم تغيير رمز الاقتران؛ أعد الاتصال بالعنوان المحلي.');
    state.code = generateCode();
    try {
      window.sessionStorage.setItem(PAIR_CODE_KEY, state.code);
    } catch (e) {}
    pairCodeText.textContent = state.code;
    renderQr();
  });

  signalUrlInput.addEventListener('input', function () {
    renderQr();
  });

  signalForm.addEventListener('submit', function (e) {
    e.preventDefault();
    connectToSignalServer(signalUrlInput.value);
  });

  disconnectBtn.addEventListener('click', function () {
    cleanupSession('');
  });

  toggleControlsBtn.addEventListener('click', function () {
    controlsPanel.hidden = !controlsPanel.hidden;
  });

  backToPairBtn.addEventListener('click', function () {
    controlsPanel.hidden = true;
    pairingView.hidden = false;
  });

  toggleOriginalBtn.addEventListener('click', function () {
    state.showOriginal = !state.showOriginal;
    toggleOriginalBtn.textContent = state.showOriginal ? 'النص الأصلي: ظاهر' : 'النص الأصلي: مخفي';
    subOriginal.hidden = !state.showOriginal;
  });

  toggleMuteBtn.addEventListener('click', function () {
    videoEl.muted = !videoEl.muted;
    toggleMuteBtn.textContent = videoEl.muted ? 'الصوت: مكتوم' : 'الصوت: شغّال';
    if (!videoEl.muted) {
      videoEl.play().catch(function () {});
    }
  });

  var segButtons = document.querySelectorAll('.btn-seg');
  var idx;
  for (idx = 0; idx < segButtons.length; idx += 1) {
    segButtons[idx].addEventListener('click', function () {
      var size = this.getAttribute('data-size');
      var pos = this.getAttribute('data-pos');
      var groupAttr = size ? 'data-size' : 'data-pos';
      var peers = document.querySelectorAll('[' + groupAttr + ']');
      var j;
      for (j = 0; j < peers.length; j += 1) {
        peers[j].classList.remove('active');
      }
      this.classList.add('active');
      if (size) state.subtitleSize = size;
      if (pos) state.subtitlePos = pos;
      updateSubtitleClasses();
    });
  }

  // Real Gamepad API polling (every 500ms while idle, 100ms when streaming)
  state.gamepadTimer = window.setInterval(pollGamepads, 250);
  window.addEventListener('gamepadconnected', pollGamepads);
  window.addEventListener('gamepaddisconnected', pollGamepads);
})();
