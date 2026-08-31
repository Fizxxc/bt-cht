const QRScanner = (function() {
    let video = null;
    let stream = null;
    let scanning = false;
    let onDetect = null;
    let detector = null;
    let scanCanvas = null;
    let scanCtx = null;
    let lastScanTime = 0;
    const DEBOUNCE_MS = 2000;

    function isSupported() {
        return (
            (typeof BarcodeDetector !== 'undefined') ||
            (typeof navigator !== 'undefined' &&
             navigator.mediaDevices &&
             navigator.mediaDevices.getUserMedia)
        );
    }

    function getUnsupportedReason() {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            return 'Browser ini tidak mendukung akses kamera. Pastikan menggunakan HTTPS atau localhost.';
        }
        if (typeof BarcodeDetector === 'undefined') {
            return 'Browser ini belum mendukung scanner QR native. Silakan gunakan Chrome, Edge, atau Safari terbaru.';
        }
        return 'Scanner tidak dapat dijalankan di environment ini.';
    }

    async function initDetector() {
        if (typeof BarcodeDetector === 'undefined') return false;
        try {
            detector = new BarcodeDetector({ formats: ['qr_code'] });
            return true;
        } catch (e) {
            console.warn('BarcodeDetector init failed:', e);
            return false;
        }
    }

    async function startScanner(videoElement, detectCallback) {
        video = videoElement;
        onDetect = detectCallback;

        if (!isSupported()) {
            alert(getUnsupportedReason());
            return false;
        }

        const hasDetector = await initDetector();
        if (!hasDetector) {
            alert('Browser ini tidak mendukung scanner QR. Silakan gunakan Chrome, Edge, atau Safari terbaru.');
            return false;
        }

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            });
            video.srcObject = stream;
            await video.play();

            scanCanvas = document.createElement('canvas');
            scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });

            scanning = true;
            requestAnimationFrame(scanLoop);
            return true;
        } catch (err) {
            console.error('Camera access failed:', err);
            alert('Gagal mengakses kamera: ' + err.message + '\nPastikan izin kamera diberikan.');
            return false;
        }
    }

    async function scanLoop() {
        if (!scanning || !video || !onDetect || !detector || !scanCtx) {
            if (scanning) requestAnimationFrame(scanLoop);
            return;
        }

        if (video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
            try {
                let text = null;
                const vw = video.videoWidth || 640;
                const vh = video.videoHeight || 480;

                scanCanvas.width = vw;
                scanCanvas.height = vh;
                scanCtx.drawImage(video, 0, 0, vw, vh);

                try {
                    const barcodes = await detector.detect(scanCanvas);
                    if (barcodes && barcodes.length > 0) {
                        text = (barcodes[0].rawValue || '').trim();
                    }
                } catch (e) {
                    console.warn('Detect error:', e);
                }

                if (text) {
                    const now = Date.now();
                    if (now - lastScanTime > DEBOUNCE_MS) {
                        lastScanTime = now;
                        onDetect(text);
                    }
                }
            } catch (e) {
                console.warn('Scan error:', e);
            }
        }

        if (scanning) {
            requestAnimationFrame(scanLoop);
        }
    }

    function stopScanner() {
        scanning = false;
        detector = null;
        lastScanTime = 0;
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }
        if (video) {
            video.srcObject = null;
            video = null;
        }
        scanCanvas = null;
        scanCtx = null;
    }

    function isScanning() {
        return scanning;
    }

    return {
        startScanner,
        stopScanner,
        isScanning,
        isSupported,
        getUnsupportedReason
    };
})();
