const App = (function() {
    let currentText = '';
    let currentQR = null;
    let updateTimer = null;
    let updateInterval = 700;
    let isEncrypted = true;
    let isListening = false;
    let recognition = null;
    let decryptedMessages = [];
    let transferCursor = 0;
    let currentTransferSession = null;
    let transferSessions = new Map();

    const TRANSFER_CONFIG = {
        minInterval: 300,
        maxInterval: 1500,
        defaultInterval: 700,
        chunkSize: 180
    };

    const els = {};

    function init() {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js').catch(err => {
                console.warn('Service Worker registration failed:', err);
            });
        }

        els.textInput = document.getElementById('textInput');
        els.qrCanvas = document.getElementById('qrCanvas');
        els.scannerVideo = document.getElementById('scannerVideo');
        els.scannedText = document.getElementById('scannedText');
        els.decryptedPreview = document.getElementById('decryptedPreview');
        els.manualQRInput = document.getElementById('manualQRInput');
        els.micBtn = document.getElementById('micBtn');
        els.micStatus = document.getElementById('micStatus');
        els.scanBtn = document.getElementById('scanBtn');
        els.scannerSection = document.getElementById('scannerSection');
        els.encryptToggle = document.getElementById('encryptToggle');
        els.encryptStatus = document.getElementById('encryptStatus');
        els.msgList = document.getElementById('msgList');
        els.clearBtn = document.getElementById('clearBtn');
        els.exportBtn = document.getElementById('exportBtn');
        els.importInput = document.getElementById('importInput');
        els.passInput = document.getElementById('passInput');
        els.setPassBtn = document.getElementById('setPassBtn');
        els.passStatus = document.getElementById('passStatus');
        els.keyStatus = document.getElementById('keyStatus');
        els.speedInput = document.getElementById('speedInput');
        els.bleSection = document.getElementById('bleSection');
        els.bleScanBtn = document.getElementById('bleScanBtn');
        els.bleConnectBtn = document.getElementById('bleConnectBtn');
        els.bleStatus = document.getElementById('bleStatus');
        els.bleCallBtn = document.getElementById('bleCallBtn');
        els.bleChatBtn = document.getElementById('bleChatBtn');

        if (CryptoManager.hasKeys()) {
            els.keyStatus.textContent = 'Kunci AES aktif';
        } else {
            els.keyStatus.textContent = 'Kunci AES: belum ada';
        }

        els.textInput.addEventListener('input', onTextInput);
        els.micBtn.addEventListener('click', toggleVoice);
        els.scanBtn.addEventListener('click', toggleScanner);
        els.encryptToggle.addEventListener('change', onEncryptToggle);
        els.clearBtn.addEventListener('click', clearAll);
        els.exportBtn.addEventListener('click', exportData);
        els.importInput.addEventListener('change', importData);
        els.setPassBtn.addEventListener('click', setPassphrase);
        els.speedInput.addEventListener('input', onSpeedChange);
        updateSpeedLabel();
        els.bleScanBtn.addEventListener('click', scanBluetooth);
        els.bleConnectBtn.addEventListener('click', connectBluetooth);
        els.bleCallBtn.addEventListener('click', startBluetoothCall);
        els.bleChatBtn.addEventListener('click', startBluetoothChat);

        const manualScanBtn = document.getElementById('manualScanBtn');
        if (manualScanBtn) {
            manualScanBtn.addEventListener('click', () => {
                const text = els.manualQRInput.value.trim();
                if (text) {
                    onScannedQR(text);
                }
            });
        }

        updateQR();
    }

    function setTransferStatusText(text) {
        if (!els.scannedText) return;
        els.scannedText.textContent = text;
    }

    function updateSpeedLabel() {
        if (!els.speedInput) return;
        const speedValue = Number(els.speedInput.value || TRANSFER_CONFIG.defaultInterval);
        const label = document.getElementById('speedLabel');
        if (label) label.textContent = String(speedValue);
    }

    function onTextInput() {
        currentText = els.textInput.value;
        scheduleQRUpdate();
    }

    function onSpeedChange() {
        const val = parseInt(els.speedInput.value, 10);
        if (!isNaN(val) && val >= TRANSFER_CONFIG.minInterval) {
            updateInterval = Math.min(val, TRANSFER_CONFIG.maxInterval);
            updateSpeedLabel();
            scheduleQRUpdate();
        }
    }

    function encodeBase64Url(value) {
        const bytes = new TextEncoder().encode(value);
        let binary = '';
        bytes.forEach(byte => {
            binary += String.fromCharCode(byte);
        });
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }

    function decodeBase64Url(value) {
        const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
        const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
        const binary = atob(normalized + pad);
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    }

    async function sha256Hex(value) {
        const bytes = new TextEncoder().encode(value);
        const hash = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(hash))
            .map(byte => byte.toString(16).padStart(2, '0'))
            .join('');
    }

    async function buildTransferFrames(rawData, transferId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`) {
        const checksum = await sha256Hex(rawData);
        const frameSize = Math.max(32, TRANSFER_CONFIG.chunkSize);
        const totalFrames = Math.max(1, Math.ceil(rawData.length / frameSize));
        const frames = [];

        for (let index = 0; index < totalFrames; index += 1) {
            const start = index * frameSize;
            const chunk = rawData.slice(start, start + frameSize);
            const payload = encodeBase64Url(chunk);
            const frameText = `${transferId}|${index}|${totalFrames}|${payload}|${checksum}`;
            frames.push({ transferId, index, totalFrames, checksum, payload, raw: frameText });
        }

        return { transferId, totalFrames, frames, checksum, rawData };
    }

    function parseTransferFrame(rawText) {
        if (!rawText || typeof rawText !== 'string') return null;
        const parts = rawText.split('|');
        if (parts.length !== 5) return null;
        const [transferId, frameIndex, totalFrames, payload, checksum] = parts;
        if (!transferId || Number.isNaN(Number(frameIndex)) || Number.isNaN(Number(totalFrames))) {
            return null;
        }
        return {
            transferId,
            index: Number(frameIndex),
            totalFrames: Number(totalFrames),
            payload,
            checksum
        };
    }

    function reconstructFromFrames(frameMap, totalFrames) {
        const ordered = [];
        for (let index = 0; index < totalFrames; index += 1) {
            if (!frameMap.has(index)) {
                return null;
            }
            const encoded = frameMap.get(index);
            ordered.push(decodeBase64Url(encoded));
        }
        return ordered.join('');
    }

    function renderCurrentTransferFrame() {
        if (!currentTransferSession || !currentTransferSession.frames || !currentTransferSession.frames.length) {
            return;
        }
        const frame = currentTransferSession.frames[transferCursor] || currentTransferSession.frames[0];
        if (!frame || !frame.raw) return;
        currentQR = new QRCodeGenerator(frame.raw, {
            errorCorrectionLevel: 1,
            version: 0
        });
        currentQR.renderToCanvas(els.qrCanvas, 5);
        const frameNumber = frame.index + 1;
        const total = currentTransferSession.totalFrames;
        const status = `Transfer ${currentTransferSession.transferId} • Frame ${frameNumber}/${total}`;
        if (els.decryptedPreview) {
            els.decryptedPreview.textContent = status;
        }
    }

    function scheduleQRUpdate() {
        if (updateTimer) clearTimeout(updateTimer);
        updateTimer = setTimeout(() => {
            updateQR();
        }, updateInterval);
    }

    async function updateQR() {
        if (!currentText || currentText.trim() === '') {
            currentTransferSession = null;
            transferCursor = 0;
            currentQR = null;
            drawEmptyQR();
            return;
        }

        let payload = currentText;
        if (isEncrypted) {
            try {
                const enc = await CryptoManager.encrypt(payload);
                payload = JSON.stringify({ e: enc.ciphertext, i: enc.iv, s: enc.salt });
            } catch (e) {
                payload = '[ENCRYPT_ERROR]';
            }
        }

        if (!currentTransferSession || currentTransferSession.rawData !== payload) {
            currentTransferSession = await buildTransferFrames(payload);
            transferCursor = 0;
        }

        try {
            renderCurrentTransferFrame();
            transferCursor = (transferCursor + 1) % currentTransferSession.totalFrames;
        } catch (e) {
            console.error('QR generation error:', e);
            drawEmptyQR();
        }
    }

    function drawEmptyQR() {
        const ctx = els.qrCanvas.getContext('2d');
        const size = 200;
        els.qrCanvas.width = size;
        els.qrCanvas.height = size;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#000000';
        ctx.font = '12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Ketik pesan di sini', size / 2, size / 2);
    }

    function toggleVoice() {
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            alert('Browser ini tidak mendukung Speech Recognition');
            return;
        }

        if (isListening) {
            stopVoice();
        } else {
            startVoice();
        }
    }

    function startVoice() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'id-ID';

        recognition.onresult = (event) => {
            let transcript = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript;
            }
            els.textInput.value = transcript;
            currentText = transcript;
            scheduleQRUpdate();
        };

        recognition.onerror = (event) => {
            console.error('Speech error:', event.error);
            stopVoice();
        };

        recognition.onend = () => {
            if (isListening) {
                recognition.start();
            }
        };

        recognition.start();
        isListening = true;
        els.micBtn.textContent = 'Stop';
        els.micBtn.classList.add('recording');
        els.micStatus.textContent = 'Mendengarkan...';
    }

    function stopVoice() {
        isListening = false;
        if (recognition) {
            recognition.stop();
            recognition = null;
        }
        els.micBtn.textContent = '🎤 Suara';
        els.micBtn.classList.remove('recording');
        els.micStatus.textContent = '';
    }

    function openScannerModal() {
        if (!els.scannerSection) return;
        els.scannerSection.style.display = 'block';
        els.scannerSection.classList.add('is-open');
        document.body.classList.add('scanner-open');
    }

    function closeScannerModal() {
        if (!els.scannerSection) return;
        els.scannerSection.style.display = 'none';
        els.scannerSection.classList.remove('is-open');
        document.body.classList.remove('scanner-open');
        els.scanBtn.textContent = '📷 Scan QR';
    }

    function showScannerFallback(message) {
        if (!els.scannedText) return;
        els.scannedText.textContent = message;
        els.decryptedPreview.textContent = '';
    }

    async function toggleScanner() {
        if (QRScanner.isScanning()) {
            QRScanner.stopScanner();
            closeScannerModal();
            return;
        }

        if (!QRScanner.isSupported()) {
            alert(QRScanner.getUnsupportedReason() + '\n\nSebagai alternatif, kamu bisa:\n1. Gunakan Chrome/Edge terbaru\n2. Paste isi QR secara manual');
            return;
        }

        openScannerModal();
        els.scannedText.textContent = 'Menunggu QR code...';
        els.decryptedPreview.textContent = '';

        const ok = await QRScanner.startScanner(els.scannerVideo, (text) => {
            onScannedQR(text);
        });

        if (!ok) {
            closeScannerModal();
        } else {
            els.scanBtn.textContent = '⏹ Stop Scan';
        }
    }

    function extractEncryptedPayload(payload) {
        if (!payload || typeof payload !== 'object') return null;

        const ciphertext = payload.e || payload.ciphertext || payload.data || payload.encrypted;
        const iv = payload.i || payload.iv || payload.initializationVector;
        const salt = payload.s || payload.salt;

        if (ciphertext && iv) {
            return { ciphertext, iv, salt };
        }
        return null;
    }

    async function handleReceivedTransfer(frame) {
        if (!frame || !frame.transferId) return false;

        let session = transferSessions.get(frame.transferId);
        if (!session) {
            session = {
                transferId: frame.transferId,
                totalFrames: frame.totalFrames,
                checksum: frame.checksum,
                seen: new Set(),
                frames: new Map(),
                complete: false
            };
            transferSessions.set(frame.transferId, session);
        }

        if (session.seen.has(frame.index)) {
            return true;
        }

        session.seen.add(frame.index);
        session.frames.set(frame.index, frame.payload);

        const receivedCount = session.frames.size;
        const totalFrames = session.totalFrames || frame.totalFrames;
        const missingFrames = [];

        for (let index = 0; index < totalFrames; index += 1) {
            if (!session.frames.has(index)) missingFrames.push(index + 1);
        }

        if (receivedCount < totalFrames) {
            setTransferStatusText(`Receiving ${receivedCount} / ${totalFrames} frames${missingFrames.length ? ' • Missing: ' + missingFrames.slice(0, 6).join(', ') : ''}`);
            return true;
        }

        const reconstructed = reconstructFromFrames(session.frames, totalFrames);
        if (!reconstructed) {
            setTransferStatusText('Transfer incomplete. Missing frames detected.');
            return false;
        }

        const expectedChecksum = session.checksum || frame.checksum;
        const actualChecksum = await sha256Hex(reconstructed);

        if (actualChecksum !== expectedChecksum) {
            setTransferStatusText('Transfer invalid: checksum mismatch.');
            return false;
        }

        session.complete = true;
        setTransferStatusText('Transfer Complete');

        try {
            const parsed = JSON.parse(reconstructed);
            const encryptedData = extractEncryptedPayload(parsed);
            if (encryptedData) {
                const decrypted = await CryptoManager.decrypt(encryptedData.ciphertext, encryptedData.iv);
                showDecryptedMessage(decrypted);
                StorageManager.addMessage({
                    text: decrypted,
                    encrypted: true,
                    direction: 'received'
                });
                els.decryptedPreview.textContent = 'Transfer Complete • Decrypted: ' + decrypted.slice(0, 120);
                renderMessages();
                return true;
            }
        } catch (e) {
            console.warn('Transfer payload not encrypted object, using raw text fallback:', e);
        }

        const plainText = String(reconstructed || '').trim();
        showDecryptedMessage(plainText);
        StorageManager.addMessage({
            text: plainText,
            encrypted: false,
            direction: 'received'
        });
        els.decryptedPreview.textContent = 'Transfer Complete • Plain: ' + plainText.slice(0, 120);
        renderMessages();
        return true;
    }

    async function onScannedQR(text) {
        if (!text) return;

        const frame = parseTransferFrame(text);
        if (frame) {
            const ok = await handleReceivedTransfer(frame);
            if (ok && frame.totalFrames > 1) {
                setTimeout(() => {
                    QRScanner.stopScanner();
                    closeScannerModal();
                }, 900);
            }
            return;
        }

        els.scannedText.textContent = 'Raw: ' + text.slice(0, 120);
        els.decryptedPreview.textContent = '';

        try {
            const parsed = JSON.parse(text);
            const encryptedData = extractEncryptedPayload(parsed);
            if (encryptedData) {
                const decrypted = await CryptoManager.decrypt(encryptedData.ciphertext, encryptedData.iv);
                showDecryptedMessage(decrypted);
                StorageManager.addMessage({
                    text: decrypted,
                    encrypted: true,
                    direction: 'received'
                });
                els.decryptedPreview.textContent = 'Decrypted: ' + decrypted.slice(0, 120);
                renderMessages();
                return;
            }
        } catch (e) {
            console.warn('Encrypted QR parse failed, trying raw text fallback:', e);
        }

        try {
            const plainText = String(text || '').trim();
            showDecryptedMessage(plainText);
            StorageManager.addMessage({
                text: plainText,
                encrypted: false,
                direction: 'received'
            });
            els.decryptedPreview.textContent = 'Plain: ' + plainText.slice(0, 120);
        } catch (e) {
            console.warn('Plain QR fallback failed:', e);
        }

        renderMessages();
    }

    function showDecryptedMessage(text) {
        decryptedMessages.unshift({
            text: text,
            timestamp: Date.now()
        });
        if (decryptedMessages.length > 50) decryptedMessages.pop();
    }

    function renderMessages() {
        const messages = StorageManager.getMessages().slice(-20);
        els.msgList.innerHTML = '';
        messages.forEach(msg => {
            const div = document.createElement('div');
            div.className = 'msg-item';
            const isSent = msg.direction === 'sent';
            div.innerHTML = `
                <span class="msg-dir">${isSent ? 'Kirim' : 'Terima'}</span>
                <span class="msg-text">${escapeHtml(msg.text).slice(0, 120)}</span>
                <span class="msg-time">${new Date(msg.timestamp).toLocaleTimeString()}</span>
                <button class="msg-delete" data-id="${msg.id}">Hapus</button>
            `;
            els.msgList.appendChild(div);
        });

        els.msgList.querySelectorAll('.msg-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const msgs = StorageManager.getMessages().filter(m => m.id !== id);
                StorageManager.set('messages', msgs);
                renderMessages();
            });
        });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function onEncryptToggle() {
        isEncrypted = els.encryptToggle.checked;
        els.encryptStatus.textContent = isEncrypted ? 'AES-256-GCM aktif' : 'Tanpa enkripsi';
        scheduleQRUpdate();
    }

    async function setPassphrase() {
        const pass = els.passInput.value;
        if (!pass || pass.length < 6) {
            els.passStatus.textContent = 'Password minimal 6 karakter';
            return;
        }

        try {
            const key = await CryptoManager.deriveKeyFromPassword(pass, crypto.getRandomValues(new Uint8Array(16)));
            const exported = await crypto.subtle.exportKey('raw', key);
            localStorage.setItem('btchat_pass_key', btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(exported)))));
            els.passStatus.textContent = 'Kunci dari password disimpan';
        } catch (e) {
            els.passStatus.textContent = 'Gagal menyimpan kunci';
        }
    }

    function clearAll() {
        if (confirm('Hapus SEMUA data lokal (pesan, kunci, setting)? Aksi ini tidak bisa dibatalkan.')) {
            CryptoManager.clearKeys();
            StorageManager.clearAll();
            localStorage.removeItem('btchat_pass_key');
            decryptedMessages = [];
            renderMessages();
            els.keyStatus.textContent = 'Kunci AES: belum ada';
            els.passInput.value = '';
            els.passStatus.textContent = 'Data dihapus';
            updateQR();
        }
    }

    function exportData() {
        const json = StorageManager.exportData();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'btchat_backup_' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(url);
    }

    function importData(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const ok = StorageManager.importData(reader.result);
            if (ok) {
                alert('Data berhasil diimpor');
                renderMessages();
            } else {
                alert('Gagal mengimpor data');
            }
        };
        reader.readAsText(file);
    }

    async function scanBluetooth() {
        if (!BluetoothChat.isSupported()) {
            alert(BluetoothChat.browserSupportMessage ? BluetoothChat.browserSupportMessage() : 'Web Bluetooth tidak didukung di browser ini. Gunakan Chrome/Edge atau mode QR manual.');
            return;
        }
        try {
            const name = await BluetoothChat.scan();
            els.bleStatus.textContent = 'Menemukan: ' + name;
        } catch (e) {
            els.bleStatus.textContent = 'Scan dibatalkan/gagal: ' + e.message;
        }
    }

    async function connectBluetooth() {
        if (!BluetoothChat.isSupported()) {
            alert(BluetoothChat.browserSupportMessage ? BluetoothChat.browserSupportMessage() : 'Web Bluetooth tidak didukung di browser ini. Gunakan Chrome/Edge atau mode QR manual.');
            return;
        }
        try {
            await BluetoothChat.connect();
            const status = BluetoothChat.getStatus();
            els.bleStatus.textContent = 'Terhubung ke ' + (status.device || 'Unknown');
        } catch (e) {
            els.bleStatus.textContent = 'Gagal terhubung: ' + e.message;
        }
    }

    function startBluetoothCall() {
        if (!BluetoothChat.isSupported()) {
            alert(BluetoothChat.browserSupportMessage ? BluetoothChat.browserSupportMessage() : 'Web Bluetooth tidak didukung di browser ini. Gunakan Chrome/Edge atau mode QR manual.');
            return;
        }
        alert('Fitur panggilan Bluetooth memerlukan server GATT khusus. Fitur ini akan diaktifkan di versi berikutnya.');
    }

    function startBluetoothChat() {
        if (!BluetoothChat.isSupported()) {
            alert(BluetoothChat.browserSupportMessage ? BluetoothChat.browserSupportMessage() : 'Web Bluetooth tidak didukung di browser ini. Gunakan Chrome/Edge atau mode QR manual.');
            return;
        }
        alert('Fitur chat Bluetooth mesh memerlukan server GATT khusus dan relay antar perangkat. Fitur ini akan diaktifkan di versi berikutnya.');
    }

    function getState() {
        return { currentText, isEncrypted, currentQR, updateInterval, decryptedMessages };
    }

    return {
        init,
        getState,
        updateQR,
        clearAll,
        exportData,
        importData,
        scanBluetooth,
        connectBluetooth,
        startBluetoothCall,
        startBluetoothChat,
        renderMessages,
        openScannerModal,
        closeScannerModal,
        showScannerFallback
    };
})();
