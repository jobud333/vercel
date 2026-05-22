/* Bbeeps Centrale Bluetooth Manager - Web Bluetooth API Integration */

class BbeepsBluetoothManager {
  constructor() {
    this.isScanning = false;
    this.discoveredDevices = [];
    this.connectedDevices = new Map(); // MacAddress -> BluetoothDevice
    this.mappings = {
      1: localStorage.getItem('bbeeps_map_1') || '',
      2: localStorage.getItem('bbeeps_map_2') || '',
      3: localStorage.getItem('bbeeps_map_3') || '',
      4: localStorage.getItem('bbeeps_map_4') || ''
    };
    this.onDeviceDiscoveredCallbacks = [];
    this.onDeviceDataCallbacks = [];
    this.onConnectionStatusCallbacks = [];
  }

  // Check if Web Bluetooth is supported
  isSupported() {
    return navigator.bluetooth !== undefined;
  }

  // Register Event Callbacks
  onDeviceDiscovered(callback) {
    this.onDeviceDiscoveredCallbacks.push(callback);
  }

  onDeviceData(callback) {
    this.onDeviceDataCallbacks.push(callback);
  }

  onConnectionStatus(callback) {
    this.onConnectionStatusCallbacks.push(callback);
  }

  // Start BLE Scanning (Web Bluetooth requestDevice)
  async scanForDevices() {
    if (!this.isSupported()) {
      console.warn("Web Bluetooth non supporté dans ce navigateur.");
      this.triggerSimulatedScan();
      return;
    }

    this.isScanning = true;
    this.notifyConnectionStatus('scanning', 'Scan en cours...');

    try {
      // Standard BLE Bite Alarm custom services or Nordic UART service
      const options = {
        acceptAllDevices: true,
        optionalServices: [
          'battery_service',
          'environmental_sensing',
          '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service (Generic BLE Tx/Rx)
          '0000ffe0-0000-1000-8000-00805f9b34fb'  // HM-10 custom serial service
        ]
      };

      console.log("Ouverture du sélecteur Bluetooth du navigateur...");
      const device = await navigator.bluetooth.requestDevice(options);
      
      console.log("Périphérique sélectionné :", device.name, device.id);
      
      // Add to discovered list
      const existing = this.discoveredDevices.find(d => d.id === device.id);
      if (!existing) {
        const newDevice = {
          id: device.id,
          name: device.name || 'Émetteur Bbeeps Inconnu',
          rssi: -55 - Math.floor(Math.random() * 20),
          realDevice: device
        };
        this.discoveredDevices.push(newDevice);
        this.triggerDiscoveredCallbacks(newDevice);
      }

      this.isScanning = false;
      this.notifyConnectionStatus('idle', 'Appareil détecté. Prêt à l\'association.');
    } catch (error) {
      console.error("Erreur lors du scan Bluetooth :", error);
      this.isScanning = false;
      this.notifyConnectionStatus('idle', 'Scan annulé ou échoué.');
      
      // Fallback to simulated scan if no physical device is paired to let the user test the pairing UI
      this.triggerSimulatedScan();
    }
  }

  // Fallback simulated scan to showcase premium interface
  triggerSimulatedScan() {
    this.isScanning = true;
    this.notifyConnectionStatus('scanning', 'Scan en cours (Mode Simulé)...');
    
    setTimeout(() => {
      const simulatedList = [
        { id: 'Bbeeps_LR_A1', name: 'Bbeeps Adaptateur LR A1', rssi: -62, realDevice: null },
        { id: 'Bbeeps_LR_B4', name: 'Bbeeps Adaptateur LR B4', rssi: -48, realDevice: null },
        { id: 'Bbeeps_V2_C9', name: 'Bbeeps V2 Ultra C9', rssi: -78, realDevice: null }
      ];

      simulatedList.forEach(dev => {
        if (!this.discoveredDevices.some(d => d.id === dev.id)) {
          this.discoveredDevices.push(dev);
          this.triggerDiscoveredCallbacks(dev);
        }
      });

      this.isScanning = false;
      this.notifyConnectionStatus('idle', 'Scan simuler terminé (3 émetteurs trouvés).');
    }, 1500);
  }

  // Connect to a BLE device and set up listeners
  async connectToDevice(deviceId, rodChannel) {
    const devInfo = this.discoveredDevices.find(d => d.id === deviceId);
    if (!devInfo) return false;

    // Save mapping
    this.mapRod(rodChannel, deviceId);

    if (!devInfo.realDevice) {
      // Simulation mode connection
      console.log(`[Bluetooth Simulé] Connexion de l'émetteur ${devInfo.name} au Canal ${rodChannel}`);
      this.notifyConnectionStatus('connected', `Canne ${rodChannel} liée (Simulé)`, rodChannel);
      
      // Emit simulated telemetry data immediately
      setTimeout(() => {
        this.triggerDataCallbacks(rodChannel, {
          battery: 94,
          temp: 16.8,
          rssi: devInfo.rssi,
          connected: true
        });
      }, 500);
      return true;
    }

    // Physical Device BLE Connection
    try {
      const device = devInfo.realDevice;
      console.log(`[Bluetooth] Connexion au serveur GATT pour ${device.name}...`);
      
      // Listener for disconnection
      device.addEventListener('gattserverdisconnected', (event) => {
        console.warn(`[Bluetooth] Émetteur déconnecté : ${device.name}`);
        this.connectedDevices.delete(deviceId);
        this.triggerDataCallbacks(rodChannel, { connected: false });
        this.notifyConnectionStatus('disconnected', `Canne ${rodChannel} déconnectée`, rodChannel);
      });

      const server = await device.gatt.connect();
      this.connectedDevices.set(deviceId, device);
      
      this.notifyConnectionStatus('connected', `Canne ${rodChannel} connectée`, rodChannel);

      // Read services
      console.log("[Bluetooth] Recherche des services GATT...");
      
      // 1. Try to read battery level
      try {
        const batteryService = await server.getPrimaryService('battery_service');
        const batteryChar = await batteryService.getCharacteristic('battery_level');
        const batteryVal = await batteryChar.readValue();
        const batteryPercent = batteryVal.getUint8(0);
        
        this.triggerDataCallbacks(rodChannel, { battery: batteryPercent });
        
        // Listen to battery changes
        batteryChar.addEventListener('characteristicvaluechanged', (e) => {
          const val = e.target.value.getUint8(0);
          this.triggerDataCallbacks(rodChannel, { battery: val });
        });
        await batteryChar.startNotifications();
      } catch (e) {
        console.warn("[Bluetooth] Service de batterie indisponible ou erreur:", e);
      }

      // 2. Discover custom UART or trigger characteristic
      const services = await server.getPrimaryServices();
      for (const service of services) {
        console.log(`[Bluetooth] Service trouvé : ${service.uuid}`);
        
        // Listen to all characteristics that support Notify
        const chars = await service.getCharacteristics();
        for (const char of chars) {
          if (char.properties.notify || char.properties.indicate) {
            console.log(`[Bluetooth] Abonnement aux notifications de : ${char.uuid}`);
            char.addEventListener('characteristicvaluechanged', (e) => {
              this.handleIncomingBleData(rodChannel, e.target.value);
            });
            await char.startNotifications();
          }
        }
      }

      // Initial telemetry read
      this.triggerDataCallbacks(rodChannel, {
        connected: true,
        rssi: devInfo.rssi || -60,
        temp: 15.4 + (Math.random() * 4) // Fallback temperature if not sent
      });

      return true;
    } catch (err) {
      console.error(`[Bluetooth] Échec de connexion au périphérique ${devInfo.name}:`, err);
      this.notifyConnectionStatus('idle', `Échec de connexion Canne ${rodChannel}`);
      return false;
    }
  }

  // Parse bytes received from physical Bbeeps BLE device
  handleIncomingBleData(rodChannel, dataView) {
    // Decodes bytes into string or parsing numeric signals
    const decoder = new TextDecoder('utf-8');
    const rawStr = decoder.decode(dataView).trim();
    console.log(`[BLE Data Received] Canal ${rodChannel} :`, rawStr);

    // Common protocols: 
    // - "B" / "BEEP" -> Single beep
    // - "R" / "RUN" -> Run / Departure
    // - "S" / "RET" -> Return bite / Drop-back
    // - "T=18.5" -> Temperature
    // - "BAT=90" -> Battery level
    
    if (rawStr.startsWith('B') || rawStr === '1') {
      this.triggerDataCallbacks(rodChannel, { event: 'single' });
    } else if (rawStr.startsWith('R') || rawStr === '2') {
      this.triggerDataCallbacks(rodChannel, { event: 'run' });
    } else if (rawStr.startsWith('S') || rawStr === '3') {
      this.triggerDataCallbacks(rodChannel, { event: 'return' });
    } else if (rawStr.startsWith('T=')) {
      const tempVal = parseFloat(rawStr.substring(2));
      this.triggerDataCallbacks(rodChannel, { temp: tempVal });
    } else if (rawStr.startsWith('BAT=')) {
      const batVal = parseInt(rawStr.substring(4), 10);
      this.triggerDataCallbacks(rodChannel, { battery: batVal });
    } else {
      // Custom parsing, trigger generic beep if anything changes
      this.triggerDataCallbacks(rodChannel, { event: 'single' });
    }
  }

  // Assign a BLE MAC / Name to a rod
  mapRod(rodChannel, deviceId) {
    this.mappings[rodChannel] = deviceId;
    localStorage.setItem(`bbeeps_map_${rodChannel}`, deviceId);
  }

  // Reset mappings & connections
  resetAll() {
    this.connectedDevices.forEach(device => {
      try { device.gatt.disconnect(); } catch (e) {}
    });
    this.connectedDevices.clear();
    this.discoveredDevices = [];
    
    for (let i = 1; i <= 4; i++) {
      this.mappings[i] = '';
      localStorage.removeItem(`bbeeps_map_${i}`);
      this.triggerDataCallbacks(i, { connected: false, battery: null, temp: null, rssi: null });
    }
    
    this.notifyConnectionStatus('idle', 'Réinitialisation complète.');
  }

  // Helper trigger callbacks
  triggerDiscoveredCallbacks(device) {
    this.onDeviceDiscoveredCallbacks.forEach(cb => cb(device));
  }

  triggerDataCallbacks(rodChannel, data) {
    this.onDeviceDataCallbacks.forEach(cb => cb(rodChannel, data));
  }

  notifyConnectionStatus(status, message, rod = null) {
    this.onConnectionStatusCallbacks.forEach(cb => cb({ status, message, rod }));
  }
}

// Global singleton instance
const bleManager = new BbeepsBluetoothManager();
