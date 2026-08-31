const CryptoManager = (function() {
    const ALGO = { name: 'AES-GCM', length: 256 };
    const PBKDF2_ALGO = { name: 'PBKDF2' };
    const HASH = { name: 'SHA-256' };
    const ITERATIONS = 100000;
    const SALT_LENGTH = 16;
    const IV_LENGTH = 12;
    const STORAGE_KEY = 'bluetooth_chat_aes_key';
    const SALT_KEY = 'bluetooth_chat_salt';

    async function getOrCreateKey() {
        let keyData = localStorage.getItem(STORAGE_KEY);
        let saltB64 = localStorage.getItem(SALT_KEY);

        if (!keyData || !saltB64) {
            const raw = crypto.getRandomValues(new Uint8Array(32));
            saltB64 = btoa(String.fromCharCode.apply(null, Array.from(crypto.getRandomValues(new Uint8Array(SALT_LENGTH)))));
            keyData = btoa(String.fromCharCode.apply(null, Array.from(raw)));
            localStorage.setItem(STORAGE_KEY, keyData);
            localStorage.setItem(SALT_KEY, saltB64);
        }

        const keyBytes = Uint8Array.from(atob(keyData), c => c.charCodeAt(0));
        const saltBytes = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));

        const key = await crypto.subtle.importKey(
            'raw',
            keyBytes,
            ALGO,
            false,
            ['encrypt', 'decrypt']
        );

        return { key, salt: saltBytes };
    }

    async function deriveKeyFromPassword(password, salt) {
        const enc = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
            'raw',
            enc.encode(password),
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );

        return crypto.subtle.deriveKey(
            { ...PBKDF2_ALGO, salt, iterations: ITERATIONS, hash: HASH },
            keyMaterial,
            ALGO,
            false,
            ['encrypt', 'decrypt']
        );
    }

    async function encrypt(plaintext) {
        const { key, salt } = await getOrCreateKey();
        const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
        const enc = new TextEncoder();
        const ciphertext = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            enc.encode(plaintext)
        );
        return {
            ciphertext: btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(ciphertext)))),
            iv: btoa(String.fromCharCode.apply(null, Array.from(iv))),
            salt: btoa(String.fromCharCode.apply(null, Array.from(salt)))
        };
    }

    async function decrypt(ciphertextB64, ivB64) {
        const { key } = await getOrCreateKey();
        const ciphertext = Uint8Array.from(atob(ciphertextB64), c => c.charCodeAt(0));
        const iv = Uint8Array.from(atob(ivB64), c => c.charCodeAt(0));

        try {
            const decrypted = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv },
                key,
                ciphertext
            );
            return new TextDecoder().decode(decrypted);
        } catch (e) {
            return '[DECRYPT_ERROR]';
        }
    }

    async function encryptWithPassword(plaintext, password) {
        const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
        const key = await deriveKeyFromPassword(password, salt);
        const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
        const enc = new TextEncoder();
        const ciphertext = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            enc.encode(plaintext)
        );
        return {
            ciphertext: btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(ciphertext)))),
            iv: btoa(String.fromCharCode.apply(null, Array.from(iv))),
            salt: btoa(String.fromCharCode.apply(null, Array.from(salt)))
        };
    }

    async function decryptWithPassword(ciphertextB64, ivB64, saltB64, password) {
        const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
        const key = await deriveKeyFromPassword(password, salt);
        const ciphertext = Uint8Array.from(atob(ciphertextB64), c => c.charCodeAt(0));
        const iv = Uint8Array.from(atob(ivB64), c => c.charCodeAt(0));

        try {
            const decrypted = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv },
                key,
                ciphertext
            );
            return new TextDecoder().decode(decrypted);
        } catch (e) {
            return '[DECRYPT_ERROR]';
        }
    }

    function clearKeys() {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(SALT_KEY);
    }

    function hasKeys() {
        return !!(localStorage.getItem(STORAGE_KEY) && localStorage.getItem(SALT_KEY));
    }

    return {
        encrypt,
        decrypt,
        encryptWithPassword,
        decryptWithPassword,
        clearKeys,
        hasKeys
    };
})();
