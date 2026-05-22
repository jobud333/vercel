/* Bbeeps Centrale Simulator - Interactive Simulation Engine */

class BbeepsSimulator {
  constructor() {
    this.activeRuns = new Map(); // rodId -> intervalId or state
    this.connectionStates = {
      1: false,
      2: false,
      3: false,
      4: false
    };
  }

  init() {
    console.log("Initialisation du simulateur...");
    this.bindSimulatorUI();
  }

  bindSimulatorUI() {
    // 1. Sim Action Buttons (Run, Return, Single Beep)
    document.querySelectorAll('.sim-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const rodId = parseInt(btn.getAttribute('data-rod'), 10);
        const actionType = btn.getAttribute('data-type');
        
        this.handleSimAction(rodId, actionType, btn);
      });
    });

    // 2. Telemetry Sliders (Temperature & Battery)
    document.querySelectorAll('.sim-temp-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const rodId = parseInt(slider.getAttribute('data-rod'), 10);
        const temp = parseFloat(slider.value);
        
        document.getElementById(`sim-temp-val-${rodId}`).textContent = `${temp}°C`;
        
        // Push update if connected
        if (this.connectionStates[rodId]) {
          bleManager.triggerDataCallbacks(rodId, { temp: temp });
        }
      });
    });

    document.querySelectorAll('.sim-bat-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const rodId = parseInt(slider.getAttribute('data-rod'), 10);
        const battery = parseInt(slider.value, 10);
        
        document.getElementById(`sim-bat-val-${rodId}`).textContent = `${battery}%`;
        
        // Push update if connected
        if (this.connectionStates[rodId]) {
          bleManager.triggerDataCallbacks(rodId, { battery: battery });
        }
      });
    });
  }

  handleSimAction(rodId, type, buttonElement) {
    // Automatically connect rod if it's offline to make testing seamless
    if (!this.connectionStates[rodId]) {
      this.toggleSimulatedConnection(rodId);
    }

    switch (type) {
      case 'single':
        console.log(`[Simulateur] Bip unique sur Canne ${rodId}`);
        bleManager.triggerDataCallbacks(rodId, { event: 'single' });
        break;

      case 'run':
        this.toggleRun(rodId, buttonElement);
        break;

      case 'return':
        this.toggleReturn(rodId, buttonElement);
        break;

      case 'toggle-conn':
        this.toggleSimulatedConnection(rodId);
        break;
    }
  }

  toggleSimulatedConnection(rodId) {
    const isConnected = !this.connectionStates[rodId];
    this.connectionStates[rodId] = isConnected;

    // Get current slider values to populate initial data
    const temp = parseFloat(document.querySelector(`.sim-temp-slider[data-rod="${rodId}"]`).value);
    const battery = parseInt(document.querySelector(`.sim-bat-slider[data-rod="${rodId}"]`).value, 10);

    if (isConnected) {
      console.log(`[Simulateur] Connexion simulée de la Canne ${rodId}`);
      
      // Associate with a fake MAC address if not set
      const macInput = document.getElementById(`map-mac-${rodId}`);
      if (!macInput.value) {
        macInput.value = `SIM_Bbeeps_Ch${rodId}`;
      }
      bleManager.mapRod(rodId, macInput.value);

      bleManager.triggerDataCallbacks(rodId, {
        connected: true,
        battery: battery,
        temp: temp,
        rssi: -50 - Math.floor(Math.random() * 25)
      });
    } else {
      console.log(`[Simulateur] Déconnexion simulée de la Canne ${rodId}`);
      this.stopRun(rodId);
      
      // Stop return if active
      this.stopReturn(rodId);

      bleManager.triggerDataCallbacks(rodId, {
        connected: false
      });
    }
  }

  toggleRun(rodId, button) {
    if (this.activeRuns.get(rodId) === 'run') {
      // Stop the run
      this.stopRun(rodId);
      button.textContent = "DÉPART (Run) 🏃‍♂️";
      button.classList.remove('active-sim-run');
    } else {
      // Stop any other active simulations on this rod
      this.stopReturn(rodId);
      
      // Start the run
      console.log(`[Simulateur] Lancement Départ continu sur Canne ${rodId}`);
      this.activeRuns.set(rodId, 'run');
      button.textContent = "STOPPER LE DÉPART 🛑";
      button.classList.add('active-sim-run');

      bleManager.triggerDataCallbacks(rodId, { event: 'run_start' });

      // Automatically timeout after 15 seconds to protect user's ears!
      setTimeout(() => {
        if (this.activeRuns.get(rodId) === 'run') {
          this.stopRun(rodId);
          button.textContent = "DÉPART (Run) 🏃‍♂️";
          button.classList.remove('active-sim-run');
        }
      }, 15000);
    }
  }

  stopRun(rodId) {
    if (this.activeRuns.get(rodId) === 'run') {
      console.log(`[Simulateur] Arrêt du Départ sur Canne ${rodId}`);
      this.activeRuns.delete(rodId);
      bleManager.triggerDataCallbacks(rodId, { event: 'run_stop' });
    }
  }

  toggleReturn(rodId, button) {
    if (this.activeRuns.get(rodId) === 'return') {
      // Stop the return
      this.stopReturn(rodId);
      button.textContent = "TOUCHE RETOUR 🔙";
      button.classList.remove('active-sim-return');
    } else {
      // Stop run if active
      this.stopRun(rodId);

      // Start return bite
      console.log(`[Simulateur] Lancement Touche retour continue sur Canne ${rodId}`);
      this.activeRuns.set(rodId, 'return');
      button.textContent = "STOPPER RETOUR 🛑";
      button.classList.add('active-sim-return');

      bleManager.triggerDataCallbacks(rodId, { event: 'return_start' });

      // Timeout after 15s
      setTimeout(() => {
        if (this.activeRuns.get(rodId) === 'return') {
          this.stopReturn(rodId);
          button.textContent = "TOUCHE RETOUR 🔙";
          button.classList.remove('active-sim-return');
        }
      }, 15000);
    }
  }

  stopReturn(rodId) {
    if (this.activeRuns.get(rodId) === 'return') {
      console.log(`[Simulateur] Arrêt de la Touche retour sur Canne ${rodId}`);
      this.activeRuns.delete(rodId);
      bleManager.triggerDataCallbacks(rodId, { event: 'return_stop' });
    }
  }
}

// Global singleton instance
const simulator = new BbeepsSimulator();
