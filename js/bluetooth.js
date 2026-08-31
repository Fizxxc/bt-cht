const BluetoothChat = (function() {
    let device = null;
    let server = null;
    let characteristic = null;
    const SERVICE_UUID = '0000fff0-0000-1000-8000-00805f9b34fb';
    const TX_CHAR_UUID = '0000fff1-0000-1000-8000-00805f9b34fb';
    const RX_CHAR_UUID = '0000fff2-0000-1000-8000-00805f9b34fb';
    let isConnected = false;
    let isCallMode = false;
    let relayNodes = [];

    function isSupported() {
        return typeof navigator !== 'undefined' && typeof navigator.bluetooth === 'object';
    }

    function browserSupportMessage() {
        const hasSecureContext = typeof window !== 'undefined' && window.isSecureContext;
        const isSafari = typeof navigator !== 'undefined' && /Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent);

        if (isSafari) {
            return 'Safari belum mendukung Web Bluetooth di versi standar. Gunakan Chrome/Edge di Android/Desktop atau lanjutkan dengan transfer QR.';
        }
        if (!hasSecureContext) {
            return 'Browser harus berjalan di HTTPS/localhost agar Web Bluetooth bisa dipakai.';
        }
        return 'Web Bluetooth tidak didukung di browser ini. Gunakan Chrome/Edge atau mode QR manual.';
    }

    async function scan() {
        if (!isSupported()) {
            throw new Error(browserSupportMessage());
        }
        device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: [SERVICE_UUID]
        });
        return device.name || 'Unknown Device';
    }

    async function connect() {
        if (!isSupported()) {
            throw new Error(browserSupportMessage());
        }
        if (!device) throw new Error('Tidak ada device yang dipilih');
        server = await device.gatt.connect();
        const service = await server.getPrimaryService(SERVICE_UUID);

        try {
            const tx = await service.getCharacteristic(TX_CHAR_UUID);
            await tx.startNotifications();
            tx.addEventListener('characteristicvaluechanged', (e) => {
                handleIncomingData(e.target.value);
            });
            characteristic = tx;
        } catch (e) {
            console.warn('TX characteristic not found, trying RX only');
            try {
                characteristic = await service.getCharacteristic(RX_CHAR_UUID);
            } catch (e2) {
                console.warn('RX characteristic not found');
            }
        }

        isConnected = true;
        device.addEventListener('gattserverdisconnected', () => {
            isConnected = false;
            onDisconnected();
        });
    }

    async function send(data) {
        if (!characteristic || !isConnected) {
            throw new Error('Tidak terhubung');
        }
        const encoder = new TextEncoder();
        await characteristic.writeValue(encoder.encode(data));
    }

    async function handleIncomingData(dataView) {
        const decoder = new TextDecoder();
        const text = decoder.decode(dataView);
        const msg = JSON.parse(text);

        if (msg.type === 'relay' && relayNodes.length < 5) {
            relayNodes.push({ device: device.name, timestamp: Date.now() });
            await forwardMessage(msg);
        }

        if (window.App && window.App.onBluetoothMessage) {
            window.App.onBluetoothMessage(msg);
        }
    }

    async function forwardMessage(msg) {
        const forwardMsg = JSON.stringify({
            type: 'relay',
            payload: msg.payload,
            hops: (msg.hops || 0) + 1
        });

        if (characteristic && isConnected) {
            await send(forwardMsg);
        }
    }

    function onDisconnected() {
        isConnected = false;
        characteristic = null;
        relayNodes = [];
        if (window.App && window.App.onBluetoothDisconnected) {
            window.App.onBluetoothDisconnected();
        }
    }

    function startCall() {
        isCallMode = true;
        if (characteristic && isConnected) {
            send(JSON.stringify({ type: 'call_start' }));
        }
    }

    function stopCall() {
        isCallMode = false;
        if (characteristic && isConnected) {
            send(JSON.stringify({ type: 'call_stop' }));
        }
    }

    function sendChatMessage(text) {
        const msg = JSON.stringify({
            type: 'chat',
            text: text,
            timestamp: Date.now(),
            hops: 0
        });
        return send(msg);
    }

    function getStatus() {
        return {
            connected: isConnected,
            device: device ? device.name : null,
            isCallMode: isCallMode,
            relayNodes: relayNodes
        };
    }

    function disconnect() {
        if (server && server.connected) {
            server.disconnect();
        }
        isConnected = false;
        characteristic = null;
        relayNodes = [];
    }

    return {
        scan,
        connect,
        send,
        startCall,
        stopCall,
        sendChatMessage,
        getStatus,
        disconnect,
        isSupported,
        browserSupportMessage
    };
})();
