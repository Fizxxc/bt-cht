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

    function canUseCamera() {
        return !!(
            typeof navigator !== 'undefined' &&
            navigator.mediaDevices &&
            navigator.mediaDevices.getUserMedia
        );
    }

    function isSupported() {
        return canUseCamera();
    }

    function getUnsupportedReason() {
        if (!canUseCamera()) {
            return 'Browser ini tidak mendukung akses kamera. Pastikan menggunakan HTTPS/localhost dan browser yang modern.';
        }
        return 'Scanner otomatis tidak tersedia di browser ini. Kamu tetap bisa menggunakan mode manual paste.';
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

            const hasDetector = await initDetector();
            if (hasDetector) {
                scanning = true;
                requestAnimationFrame(scanLoop);
            } else {
                scanning = false;
                detector = null;
                if (window.App && window.App.showScannerFallback) {
                    window.App.showScannerFallback('Scanner otomatis tidak tersedia di browser ini. Gunakan mode paste manual untuk QR AES-256-GCM.');
                }
            }
            return true;
        } catch (err) {
            console.error('Camera access failed:', err);
            alert('Gagal mengakses kamera: ' + (err && err.message ? err.message : err) + '\nPastikan izin kamera diberikan.');
            return false;
        }
    }

    async function scanLoop() {
        if (!scanning || !video || !onDetect || !scanCtx) {
            return;
        }

        if (!detector) {
            scanning = false;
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
        onDetect = null;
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
