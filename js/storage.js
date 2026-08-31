const StorageManager = (function() {
    const PREFIX = 'btchat_';
    const MESSAGES_KEY = PREFIX + 'messages';
    const SETTINGS_KEY = PREFIX + 'settings';
    const KEYS_KEY = PREFIX + 'keys';

    function get(key) {
        try {
            const val = localStorage.getItem(PREFIX + key);
            return val ? JSON.parse(val) : null;
        } catch (e) {
            return null;
        }
    }

    function set(key, value) {
        try {
            localStorage.setItem(PREFIX + key, JSON.stringify(value));
            return true;
        } catch (e) {
            console.error('Storage error:', e);
            return false;
        }
    }

    function remove(key) {
        localStorage.removeItem(PREFIX + key);
    }

    function addMessage(msg) {
        const messages = getMessages();
        messages.push({
            id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            timestamp: Date.now(),
            encrypted: msg.encrypted !== false,
            text: msg.text || '',
            direction: msg.direction || 'sent',
            source: msg.source || 'local'
        });
        return set('messages', messages.slice(-100));
    }

    function getMessages() {
        return get('messages') || [];
    }

    function clearMessages() {
        localStorage.removeItem(MESSAGES_KEY);
    }

    function getSetting(key, defaultValue) {
        const settings = get('settings') || {};
        return settings[key] !== undefined ? settings[key] : defaultValue;
    }

    function setSetting(key, value) {
        const settings = get('settings') || {};
        settings[key] = value;
        return set('settings', settings);
    }

    function getSavedKeys() {
        return get('keys') || [];
    }

    function addKey(keyData) {
        const keys = getSavedKeys();
        keys.push({
            id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            name: keyData.name || 'Key ' + (keys.length + 1),
            salt: keyData.salt || '',
            created: Date.now()
        });
        return set('keys', keys);
    }

    function removeKey(id) {
        const keys = getSavedKeys().filter(k => k.id !== id);
        return set('keys', keys);
    }

    function clearAll() {
        Object.keys(localStorage).forEach(k => {
            if (k.startsWith(PREFIX)) {
                localStorage.removeItem(k);
            }
        });
    }

    function exportData() {
        const data = {
            messages: getMessages(),
            settings: get('settings') || {},
            keys: getSavedKeys(),
            exported: Date.now()
        };
        return JSON.stringify(data);
    }

    function importData(jsonStr) {
        try {
            const data = JSON.parse(jsonStr);
            if (data.messages) set('messages', data.messages);
            if (data.settings) set('settings', data.settings);
            if (data.keys) set('keys', data.keys);
            return true;
        } catch (e) {
            return false;
        }
    }

    return {
        get,
        set,
        remove,
        addMessage,
        getMessages,
        clearMessages,
        getSetting,
        setSetting,
        getSavedKeys,
        addKey,
        removeKey,
        clearAll,
        exportData,
        importData
    };
})();
