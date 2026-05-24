/* Bbeeps Centrale Main App Coordinator - Core Logic & UI Handler */

class BbeepsApp {
  constructor() {
    this.rods = {
      1: { name: "Canne Gauche", mac: "", connected: false, battery: null, temp: null, rssi: null, state: 'disconnected', lastBite: null, totalBites: 0 },
      2: { name: "Canne Centre G.", mac: "", connected: false, battery: null, temp: null, rssi: null, state: 'disconnected', lastBite: null, totalBites: 0 },
      3: { name: "Canne Centre D.", mac: "", connected: false, battery: null, temp: null, rssi: null, state: 'disconnected', lastBite: null, totalBites: 0 },
      4: { name: "Canne Droite", mac: "", connected: false, battery: null, temp: null, rssi: null, state: 'disconnected', lastBite: null, totalBites: 0 }
    };

    this.settings = {
      volume: 80,
      siren: 'polyphonic',
      differentiateReturn: true,
      vibrate: true,
      vibratePattern: 'pulse',
      flash: true,
      flashDuration: 5,
      wakelock: false
    };

    this.history = JSON.parse(localStorage.getItem('bbeeps_history')) || [];
    this.wakeLock = null;
    this.activeRunRods = new Set(); // Keep track of which rods are currently running
    this.activeReturnRods = new Set(); // Keep track of returning rods
  }

  init() {
    console.log("Démarrage de la Centrale Bbeeps...");
    
    this.loadPersistentState();
    this.bindNavigation();
    this.bindSettingsUI();
    this.bindBluetoothUI();
    this.setupBluetoothListeners();
    this.renderAll();
    this.startClock();
    
    // Initialize Simulator
    simulator.init();

    // Check PWA Installation state
    this.setupPwaInstall();

    // Auto-restore already paired BLE devices
    setTimeout(() => {
      if (bleManager.isSupported()) {
        bleManager.restorePairedDevices();
      }
    }, 800);
  }

  // Load rods and settings from localStorage
  loadPersistentState() {
    // 1. Settings
    const savedSettings = localStorage.getItem('bbeeps_settings');
    if (savedSettings) {
      this.settings = { ...this.settings, ...JSON.parse(savedSettings) };
    }

    // Load sound configurations into audio engine immediately
    audioEngine.setVolume(this.settings.volume);
    audioEngine.setSirenType(this.settings.siren);
    audioEngine.setDifferentiateReturn(this.settings.differentiateReturn);

    // 2. Custom Rod Names
    for (let i = 1; i <= 4; i++) {
      const customName = localStorage.getItem(`bbeeps_rod_name_${i}`);
      if (customName) {
        this.rods[i].name = customName;
      }
      
      // Load BLE mapping
      const mappedMac = localStorage.getItem(`bbeeps_map_${i}`);
      if (mappedMac) {
        this.rods[i].mac = mappedMac;
        this.rods[i].connected = true;
        this.rods[i].state = 'monitoring';
      }
    }
  }

  saveSettings() {
    localStorage.setItem('bbeeps_settings', JSON.stringify(this.settings));
  }

  // 1. NAVIGATION & TABS
  bindNavigation() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab');
        
        // Toggle Nav Buttons
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Toggle Tab Panels
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        document.getElementById(targetTab).classList.add('active');
        
        // Auto-initialize sound context on first tab change to unlock audio
        audioEngine.initContext();
      });
    });
  }

  // 2. SETTINGS UI ACTIONS
  bindSettingsUI() {
    // Volume Control
    const volSlider = document.getElementById('setting-volume');
    const volVal = document.getElementById('volume-val');
    volSlider.value = this.settings.volume;
    volVal.textContent = `${this.settings.volume}%`;
    volSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      volVal.textContent = `${val}%`;
      this.settings.volume = val;
      audioEngine.setVolume(val);
      this.saveSettings();
    });

    // Siren Select
    const sirenSelect = document.getElementById('setting-siren');
    sirenSelect.value = this.settings.siren;
    sirenSelect.addEventListener('change', (e) => {
      this.settings.siren = e.target.value;
      audioEngine.setSirenType(e.target.value);
      this.saveSettings();
    });

    // Sound Differentiate Return
    const diffCheck = document.getElementById('setting-differentiate-return');
    diffCheck.checked = this.settings.differentiateReturn;
    diffCheck.addEventListener('change', (e) => {
      this.settings.differentiateReturn = e.target.checked;
      audioEngine.setDifferentiateReturn(e.target.checked);
      this.saveSettings();
    });

    // Sound Test Button
    document.getElementById('btn-sound-test').addEventListener('click', () => {
      audioEngine.initContext();
      audioEngine.playSingleBeep(false);
      setTimeout(() => audioEngine.playSingleBeep(true), 400);
    });

    // Mute Button in Dashboard
    const btnMute = document.getElementById('btn-audio-toggle');
    const iconSoundOn = document.getElementById('icon-sound-on');
    const iconSoundOff = document.getElementById('icon-sound-off');
    btnMute.addEventListener('click', () => {
      const isMuted = audioEngine.toggleMute();
      if (isMuted) {
        iconSoundOn.classList.add('hidden');
        iconSoundOff.classList.remove('hidden');
        btnMute.querySelector('.btn-text').textContent = "Sourd";
        btnMute.style.borderColor = "var(--accent-red)";
      } else {
        iconSoundOn.classList.remove('hidden');
        iconSoundOff.classList.add('hidden');
        btnMute.querySelector('.btn-text').textContent = "Muet";
        btnMute.style.borderColor = "rgba(255, 255, 255, 0.08)";
      }
    });

    // Physical Alerts
    const vibCheck = document.getElementById('setting-vibrate');
    vibCheck.checked = this.settings.vibrate;
    vibCheck.addEventListener('change', (e) => {
      this.settings.vibrate = e.target.checked;
      this.saveSettings();
    });

    const vibSelect = document.getElementById('setting-vibrate-pattern');
    vibSelect.value = this.settings.vibratePattern;
    vibSelect.addEventListener('change', (e) => {
      this.settings.vibratePattern = e.target.value;
      this.saveSettings();
    });

    const flashCheck = document.getElementById('setting-flash');
    flashCheck.checked = this.settings.flash;
    flashCheck.addEventListener('change', (e) => {
      this.settings.flash = e.target.checked;
      this.saveSettings();
    });

    const flashSlider = document.getElementById('setting-flash-duration');
    const flashVal = document.getElementById('flash-duration-val');
    flashSlider.value = this.settings.flashDuration;
    flashVal.textContent = `${this.settings.flashDuration} sec`;
    flashSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      flashVal.textContent = `${val} sec`;
      this.settings.flashDuration = val;
      this.saveSettings();
    });

    // Wake Lock
    const wakeCheck = document.getElementById('setting-wakelock');
    wakeCheck.checked = this.settings.wakelock;
    wakeCheck.addEventListener('change', (e) => {
      this.settings.wakelock = e.target.checked;
      this.saveSettings();
      this.handleWakeLockChange();
    });

    // Custom Names Fields
    for (let i = 1; i <= 4; i++) {
      const nameField = document.getElementById(`setting-name-${i}`);
      nameField.value = this.rods[i].name;
      nameField.addEventListener('change', (e) => {
        const newName = e.target.value.trim() || `Canne ${i}`;
        this.rods[i].name = newName;
        localStorage.setItem(`bbeeps_rod_name_${i}`, newName);
        
        // Dynamically update UI
        document.getElementById(`rod-name-${i}`).textContent = newName;
        this.saveSettings();
      });
    }

    // Clear History Button
    document.getElementById('btn-clear-history').addEventListener('click', () => {
      if (confirm("Voulez-vous vraiment vider tout l'historique des touches ?")) {
        this.history = [];
        localStorage.removeItem('bbeeps_history');
        this.renderHistory();
      }
    });
  }

  // 3. BLUETOOTH & CONNECTIONS PANEL
  bindBluetoothUI() {
    const scanBtn = document.getElementById('btn-ble-scan');
    scanBtn.addEventListener('click', () => {
      bleManager.scanForDevices();
    });

    document.getElementById('btn-ble-reset').addEventListener('click', () => {
      if (confirm("Voulez-vous réinitialiser toutes les connexions Bluetooth ?")) {
        bleManager.resetAll();
        // Clear mapping inputs
        for (let i = 1; i <= 4; i++) {
          document.getElementById(`map-mac-${i}`).value = '';
        }
      }
    });

    // Save manually set mappings
    document.querySelectorAll('.save-map-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const rodId = btn.getAttribute('data-rod');
        const inputVal = document.getElementById(`map-mac-${rodId}`).value.trim();
        
        bleManager.mapRod(rodId, inputVal);
        this.rods[rodId].mac = inputVal;
        
        // Attempt simulated or direct binding
        if (inputVal) {
          bleManager.connectToDevice(inputVal, rodId);
          alert(`Canne ${rodId} liée à l'émetteur : ${inputVal}`);
        } else {
          alert(`Veuillez entrer un identifiant ou une adresse MAC valide.`);
        }
      });
    });

    // Hydrate existing mappings in inputs
    for (let i = 1; i <= 4; i++) {
      document.getElementById(`map-mac-${i}`).value = this.rods[i].mac;
    }
  }

  hasMappedRods() {
    for (let i = 1; i <= 4; i++) {
      if (this.rods[i].mac) return true;
    }
    return false;
  }

  setupBluetoothListeners() {
    // 1. A new device was discovered
    bleManager.onDeviceDiscovered((dev) => {
      this.renderDiscoveredList();
    });

    // 2. Status Updates (scanning, connected...)
    bleManager.onConnectionStatus((status) => {
      const banner = document.getElementById('status-bluetooth');
      const text = banner.querySelector('.badge-text');

      if (status.status === 'scanning') {
        banner.className = 'status-badge status-warning';
        text.textContent = 'Scan en cours...';
      } else if (status.status === 'connected' || bleManager.connectedDevices.size > 0 || this.hasMappedRods()) {
        banner.className = 'status-badge status-active';
        text.textContent = 'Centrale Armée';
        
        // Flash top header green
        banner.style.animation = 'badge-pulse 0.5s 2';
      } else {
        banner.className = 'status-badge status-idle';
        text.textContent = 'Bluetooth Inactif';
      }

      document.getElementById('scan-status-text').textContent = status.message;
      this.updateConnectedBadge();
    });

    // 3. Telemetry and Bite Events from BLE devices
    bleManager.onDeviceData((rodChannel, data) => {
      this.handleBleTelemetry(rodChannel, data);
    });
  }

  // 4. TELEMETRY & BITE DISPATCHER
  handleBleTelemetry(rodId, data) {
    const rod = this.rods[rodId];
    if (!rod) return;

    // A. Connection Status
    if (data.connected !== undefined) {
      rod.connected = data.connected;
      rod.state = data.connected ? 'monitoring' : 'disconnected';
      
      if (!data.connected) {
        rod.battery = null;
        rod.temp = null;
        rod.rssi = null;
      }
    }

    // B. Telemetry
    if (data.battery !== undefined) rod.battery = data.battery;
    if (data.temp !== undefined) rod.temp = data.temp;
    if (data.rssi !== undefined) rod.rssi = data.rssi;

    // C. Bite Alarm Events
    if (data.event !== undefined) {
      if (data.event === 'single') {
        this.triggerBiteAlert(rodId, 'bip');
      } else if (data.event === 'run') {
        this.triggerBiteAlert(rodId, 'run');
      } else if (data.event === 'return') {
        this.triggerBiteAlert(rodId, 'return');
      }
    }

    // D. Run start/stop hooks from Simulator or smart parser
    if (data.event === 'run_start') {
      this.startContinuousAlarm(rodId, false);
    } else if (data.event === 'run_stop') {
      this.stopContinuousAlarm(rodId, false);
    } else if (data.event === 'return_start') {
      this.startContinuousAlarm(rodId, true);
    } else if (data.event === 'return_stop') {
      this.stopContinuousAlarm(rodId, true);
    }

    this.renderRodCard(rodId);
    this.updateConnectedBadge();
  }

  // Triggers one-off vibration & audio & flash
  triggerBiteAlert(rodId, type) {
    const isReturn = (type === 'return');
    
    // Play Audio
    audioEngine.playSingleBeep(isReturn);

    // Vibrate
    this.triggerVibration(isReturn ? 'double' : 'short');

    // Visual Flash
    this.triggerScreenFlash();

    // Log Bite in local memory and UI
    this.logBiteEvent(rodId, isReturn ? 'Touche Retour' : 'Bip Unique');
  }

  // Continuous run/siren management
  startContinuousAlarm(rodId, isReturn = false) {
    const rod = this.rods[rodId];
    if (!rod) return;

    rod.state = isReturn ? 'return' : 'run';
    this.renderRodCard(rodId);

    if (isReturn) {
      this.activeReturnRods.add(rodId);
    } else {
      this.activeRunRods.add(rodId);
    }

    // Start Audio Siren
    audioEngine.startRunSiren(isReturn);

    // Vibration Loop
    this.startContinuousVibration(isReturn ? 'double' : 'continuous');

    // Visual Flash Loop
    this.startContinuousFlash();

    // Log the run
    this.logBiteEvent(rodId, isReturn ? 'Départ Retour 🔙' : 'DÉPART (Run) 🏃‍♂️');
  }

  stopContinuousAlarm(rodId, isReturn = false) {
    const rod = this.rods[rodId];
    if (!rod) return;

    rod.state = 'monitoring';
    this.renderRodCard(rodId);

    this.activeRunRods.delete(rodId);
    this.activeReturnRods.delete(rodId);

    // Stop sound only if no other rods are currently running
    if (this.activeRunRods.size === 0 && this.activeReturnRods.size === 0) {
      audioEngine.stopRunSiren();
      this.stopContinuousVibration();
      this.stopContinuousFlash();
    }
  }

  // 5. PHYSICAL ALERTS (VIBRATION & FLASH)
  triggerVibration(patternType) {
    if (!this.settings.vibrate || !('vibrate' in navigator)) return;

    if (patternType === 'short') {
      navigator.vibrate(80);
    } else if (patternType === 'double') {
      navigator.vibrate([100, 80, 100]);
    }
  }

  startContinuousVibration(type) {
    if (!this.settings.vibrate || !('vibrate' in navigator)) return;

    this.stopContinuousVibration(); // Clean previous

    let pattern = [1000, 300];
    if (type === 'double') {
      pattern = [200, 100, 200, 500];
    } else if (this.settings.vibratePattern === 'pulse') {
      pattern = [150, 100, 150, 100, 150, 400];
    }

    this.vibrateIntervalId = setInterval(() => {
      navigator.vibrate(pattern);
    }, 1500);
    navigator.vibrate(pattern); // Initial call
  }

  stopContinuousVibration() {
    if (this.vibrateIntervalId) {
      clearInterval(this.vibrateIntervalId);
      this.vibrateIntervalId = null;
    }
    if ('vibrate' in navigator) {
      navigator.vibrate(0); // Stop immediately
    }
  }

  triggerScreenFlash() {
    if (!this.settings.flash) return;
    const overlay = document.getElementById('alarm-overlay');
    overlay.classList.remove('hidden');
    overlay.classList.add('flashing');
    
    // Remove class after animation finishes
    setTimeout(() => {
      overlay.classList.remove('flashing');
      overlay.classList.add('hidden');
    }, 350);
  }

  startContinuousFlash() {
    if (!this.settings.flash) return;
    this.stopContinuousFlash(); // Clean previous

    const overlay = document.getElementById('alarm-overlay');
    overlay.classList.remove('hidden');

    this.flashIntervalId = setInterval(() => {
      overlay.classList.add('flashing');
      setTimeout(() => overlay.classList.remove('flashing'), 300);
    }, 450);
  }

  stopContinuousFlash() {
    if (this.flashIntervalId) {
      clearInterval(this.flashIntervalId);
      this.flashIntervalId = null;
    }
    const overlay = document.getElementById('alarm-overlay');
    overlay.classList.remove('flashing');
    overlay.classList.add('hidden');
  }

  // 6. SCREEN WAKE LOCK MANAGEMENT
  async handleWakeLockChange() {
    const banner = document.getElementById('status-wakelock');
    const text = banner.querySelector('.badge-text');

    if (this.settings.wakelock) {
      if ('wakeLock' in navigator) {
        try {
          this.wakeLock = await navigator.wakeLock.request('screen');
          banner.className = 'status-badge status-active';
          text.textContent = 'Écran Éveillé';
          console.log("[Wake Lock] Activé avec succès.");
          
          this.wakeLock.addEventListener('release', () => {
            console.log("[Wake Lock] Libéré.");
          });
        } catch (err) {
          console.warn("[Wake Lock] Échec d'activation :", err);
          banner.className = 'status-badge status-warning';
          text.textContent = 'Écran standard';
        }
      } else {
        banner.className = 'status-badge status-warning';
        text.textContent = 'Non supporté';
      }
    } else {
      if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
      banner.className = 'status-badge status-idle';
      text.textContent = 'Écran en Veille';
    }
  }

  // 7. HISTORIQUE & STATISTIQUES LOGIC
  logBiteEvent(rodId, typeStr) {
    const rod = this.rods[rodId];
    if (!rod) return;

    rod.totalBites++;
    const now = new Date();
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    rod.lastBite = timeStr;

    const event = {
      id: Date.now() + Math.random().toString(36).substring(2, 7),
      timestamp: now.toISOString(),
      timeFormatted: timeStr,
      rodId: rodId,
      rodName: rod.name,
      type: typeStr,
      temp: rod.temp !== null ? `${rod.temp}°C` : 'N/C',
      duration: 'Standard'
    };

    this.history.unshift(event); // Add to beginning of array
    // Cap history at 150 entries to save localstorage
    if (this.history.length > 150) this.history.pop();

    localStorage.setItem('bbeeps_history', JSON.stringify(this.history));
    
    this.renderHistory();
  }

  // 8. RENDERING ENGINES
  renderAll() {
    this.renderRodCards();
    this.renderHistory();
    this.renderDiscoveredList();
    this.updateConnectedBadge();
  }

  renderRodCards() {
    for (let i = 1; i <= 4; i++) {
      this.renderRodCard(i);
    }
  }

  renderRodCard(rodId) {
    const rod = this.rods[rodId];
    const card = document.getElementById(`rod-${rodId}`);
    if (!card) return;

    // 1. Update css classes based on state
    card.className = `rod-card ${rod.state}`;

    // 2. Telemetry
    document.getElementById(`rod-bat-${rodId}`).textContent = rod.battery !== null ? `${rod.battery}%` : '--%';
    document.getElementById(`rod-temp-${rodId}`).textContent = rod.temp !== null ? `${rod.temp.toFixed(1)}°C` : '--°C';
    document.getElementById(`rod-rssi-${rodId}`).textContent = rod.rssi !== null ? `${rod.rssi} dBm` : '-- dBm';
    document.getElementById(`rod-mac-${rodId}`).textContent = rod.mac || 'Non assigné';
    document.getElementById(`rod-name-${rodId}`).textContent = rod.name;
    document.getElementById(`rod-last-${rodId}`).textContent = rod.lastBite || 'Aucun';

    // 3. Status text
    const label = document.getElementById(`rod-status-text-${rodId}`);
    if (rod.state === 'disconnected') {
      label.textContent = "DÉCONNECTÉE";
    } else if (rod.state === 'monitoring') {
      label.textContent = "EN VEILLE";
    } else if (rod.state === 'run') {
      label.textContent = "DÉPART !!!";
    } else if (rod.state === 'return') {
      label.textContent = "TOUCHE RETOUR";
    }
  }

  renderHistory() {
    const tbody = document.getElementById('history-rows');
    if (!tbody) return;

    if (this.history.length === 0) {
      tbody.innerHTML = `
        <tr class="history-empty-row">
          <td colspan="5">Aucune touche enregistrée pour le moment. Activez le simulateur ou connectez des détecteurs !</td>
        </tr>
      `;
      this.updateHistoryStats(0, 0, 0, '--');
      return;
    }

    let runsCount = 0;
    let returnsCount = 0;
    let rodCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };

    let html = '';
    this.history.forEach(row => {
      let badgeClass = 'badge-single';
      if (row.type.includes('DÉPART')) {
        badgeClass = 'badge-run';
        runsCount++;
      } else if (row.type.includes('Retour')) {
        badgeClass = 'badge-return';
        returnsCount++;
      }
      
      rodCounts[row.rodId] = (rodCounts[row.rodId] || 0) + 1;

      html += `
        <tr>
          <td><strong>${row.timeFormatted}</strong></td>
          <td><span class="rod-color-dot" style="background-color: ${this.getRodColor(row.rodId)}; display: inline-block; margin-right: 4px;"></span> ${row.rodName}</td>
          <td><span class="hist-event-badge ${badgeClass}">${row.type}</span></td>
          <td>Bite trigger signal</td>
          <td>${row.temp}</td>
        </tr>
      `;
    });

    tbody.innerHTML = html;

    // Find favorite rod
    let favRodId = '--';
    let maxBites = 0;
    for (let i = 1; i <= 4; i++) {
      if (rodCounts[i] > maxBites) {
        maxBites = rodCounts[i];
        favRodId = this.rods[i].name;
      }
    }

    this.updateHistoryStats(this.history.length, runsCount, returnsCount, favRodId);
  }

  updateHistoryStats(total, runs, returns, fav) {
    document.getElementById('stat-total-touches').textContent = total;
    document.getElementById('stat-total-runs').textContent = runs;
    document.getElementById('stat-total-returns').textContent = returns;
    document.getElementById('stat-favorite-rod').textContent = fav;
  }

  renderDiscoveredList() {
    const list = document.getElementById('discovered-list');
    if (!list) return;

    if (bleManager.discoveredDevices.length === 0) {
      list.innerHTML = `
        <div class="list-empty-state">
          Aucun émetteur détecté. Cliquez sur "Lancer un Scan".
        </div>
      `;
      return;
    }

    let html = '';
    bleManager.discoveredDevices.forEach(dev => {
      html += `
        <div class="discovered-item">
          <div class="dev-info">
            <span class="dev-name">${dev.name}</span>
            <span class="dev-mac">${dev.id} <span class="dev-rssi">${dev.rssi} dBm</span></span>
          </div>
          <div class="dev-actions">
            <select class="map-select" data-id="${dev.id}">
              <option value="1">Canne 1</option>
              <option value="2">Canne 2</option>
              <option value="3">Canne 3</option>
              <option value="4">Canne 4</option>
            </select>
            <button class="primary-btn btn-sm bind-device-btn" data-id="${dev.id}">Lier</button>
          </div>
        </div>
      `;
    });

    list.innerHTML = html;

    // Bind binding clicks
    list.querySelectorAll('.bind-device-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const devId = btn.getAttribute('data-id');
        const select = list.querySelector(`.map-select[data-id="${devId}"]`);
        const rodId = parseInt(select.value, 10);
        
        // Link inputs mapping panel
        document.getElementById(`map-mac-${rodId}`).value = devId;
        this.rods[rodId].mac = devId;

        bleManager.connectToDevice(devId, rodId);
      });
    });
  }

  updateConnectedBadge() {
    let count = 0;
    for (let i = 1; i <= 4; i++) {
      if (this.rods[i].connected) count++;
    }
    const badge = document.getElementById('connected-count-badge');
    badge.textContent = `${count}/4 Cannes Connectées`;
    if (count > 0) {
      badge.className = 'active-badge pulse-green';
    } else {
      badge.className = 'active-badge badge-gray';
    }
  }

  // 9. UTILITIES & CLOCK
  startClock() {
    const footerTime = document.getElementById('footer-time');
    const updateTime = () => {
      const now = new Date();
      footerTime.textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    };
    updateTime();
    setInterval(updateTime, 60000);
  }

  getRodColor(rodId) {
    switch (parseInt(rodId, 10)) {
      case 1: return '#38bdf8'; // Blue
      case 2: return '#22c55e'; // Green
      case 3: return '#f59e0b'; // Amber
      case 4: return '#ec4899'; // Pink
      default: return '#94a3b8';
    }
  }

  // PWA Prompt installer
  setupPwaInstall() {
    let deferredPrompt;
    const installContainer = document.getElementById('pwa-install-container');
    const installBtn = document.getElementById('btn-pwa-install');

    window.addEventListener('beforeinstallprompt', (e) => {
      // Prevent Chrome 67 and earlier from automatically showing the prompt
      e.preventDefault();
      // Stash the event so it can be triggered later.
      deferredPrompt = e;
      // Update UI to notify the user they can install the PWA
      installContainer.classList.remove('hidden');

      installBtn.addEventListener('click', () => {
        // Hide our custom install UI
        installContainer.classList.add('hidden');
        // Show the prompt
        deferredPrompt.prompt();
        // Wait for the user to respond to the prompt
        deferredPrompt.userChoice.then((choiceResult) => {
          if (choiceResult.outcome === 'accepted') {
            console.log('User accepted the PWA install prompt');
          } else {
            console.log('User dismissed the PWA install prompt');
          }
          deferredPrompt = null;
        });
      });
    });

    window.addEventListener('appinstalled', (evt) => {
      console.log('Bbeeps PWA installée avec succès !');
      installContainer.classList.add('hidden');
    });
  }
}

// Instantiate and start app on page load
window.addEventListener('DOMContentLoaded', () => {
  const app = new BbeepsApp();
  window.bbeepsApp = app; // Expose globally for debug
  app.init();
});
