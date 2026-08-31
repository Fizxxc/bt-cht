(function(root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory();
    } else {
        root.QRCodeGenerator = factory();
    }
})(this, function() {
    'use strict';

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    for (var i = 0; i < 8; i++) EXP_TABLE[i] = 1 << i;
    for (; i < 256; i++) EXP_TABLE[i] = EXP_TABLE[i - 4] ^ EXP_TABLE[i - 5] ^ EXP_TABLE[i - 6] ^ EXP_TABLE[i - 8];
    for (i = 0; i < 255; i++) LOG_TABLE[EXP_TABLE[i]] = i;

    function gmul(a, b) {
        if (a === 0 || b === 0) return 0;
        return EXP_TABLE[(LOG_TABLE[a] + LOG_TABLE[b]) % 255];
    }

    function gexp(exp) {
        while (exp < 0) exp += 255;
        while (exp >= 255) exp -= 255;
        return EXP_TABLE[exp];
    }

    function multiplyPoly(p1, p2) {
        var result = new Array(p1.length + p2.length - 1).fill(0);
        for (var i = 0; i < p1.length; i++) {
            for (var j = 0; j < p2.length; j++) {
                result[i + j] ^= gmul(p1[i], p2[j]);
            }
        }
        return result;
    }

    function rsGeneratorPoly(degree) {
        var poly = [1];
        for (var i = 0; i < degree; i++) {
            poly = multiplyPoly(poly, [1, gexp(i)]);
        }
        return poly;
    }

    function rsEncode(data, ecBytes) {
        var gen = rsGeneratorPoly(ecBytes);
        var buf = data.slice().concat(new Array(ecBytes).fill(0));
        for (var i = 0; i < data.length; i++) {
            if (buf[i] !== 0) {
                for (var j = 0; j < gen.length; j++) {
                    buf[i + j] ^= gmul(gen[j], buf[i]);
                }
            }
        }
        return buf.slice(data.length, data.length + ecBytes);
    }

    var ALIGNMENT_PATTERN_POSITIONS = [
        null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
        [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
    ];

    var RS_BLOCK_INFO = [
        null,
        [[1,19,7,0,0,0],[1,16,10,0,0,0],[1,13,13,0,0,0],[1,9,17,0,0,0]],
        [[1,34,10,0,0,0],[1,28,16,0,0,0],[1,24,20,0,0,0],[1,16,28,0,0,0]],
        [[1,58,16,0,0,0],[1,44,30,0,0,0],[2,21,16,0,0,0],[2,13,24,0,0,0]],
        [[1,86,20,0,0,0],[2,32,21,0,0,0],[2,31,22,0,0,0],[2,19,34,0,0,0]],
        [[2,57,15,0,0,0],[2,43,29,0,0,0],[2,42,30,0,0,0],[2,27,45,0,0,0]],
        [[2,69,25,0,0,0],[2,51,43,0,0,0],[2,49,45,0,0,0],[4,16,31,0,0,0]],
        [[2,85,36,0,0,0],[2,61,60,0,0,0],[2,59,62,0,0,0],[2,19,41,2,19,42]],
        [[2,97,42,0,0,0],[2,72,67,0,0,0],[2,70,69,0,0,0],[2,22,47,2,22,48]],
        [[2,116,50,0,0,0],[2,86,80,0,0,0],[2,83,83,0,0,0],[4,26,57,0,0,0]],
        [[2,136,52,0,0,0],[2,108,80,0,0,0],[2,104,84,0,0,0],[4,36,58,0,0,0]]
    ];

    var FORMAT_INFO = [
        [0x77c4,0x75f9,0x76b0,0x73eb,0x7b20,0x7a7b,0x7932,0x7837],
        [0x5412,0x556d,0x56b4,0x57ed,0x58c4,0x599d,0x5af3,0x5b2e],
        [0x355f,0x3422,0x3779,0x3606,0x394d,0x3830,0x3a53,0x3b2c],
        [0x1689,0x17f6,0x14bd,0x15c2,0x1aa9,0x1bd6,0x189f,0x19d0]
    ];

    var VERSION_INFO = [
        null,null,null,
        0x07C94,0x085BC,0x09A99,0x0AD4D,0x0C2F9,
        0x0D6E7,0x0EA98,0x0F52B,0x114EA,0x128D6,
        0x14DD1,0x163CF,0x18799,0x1A45D,0x1BF96,
        0x1D3F9,0x1F320
    ];

    var EC_LEVEL_INDICATOR = [1, 0, 3, 2];

    var MASK_PATTERN = [
        function(i, j) { return (i + j) % 2 === 0; },
        function(i, j) { return i % 2 === 0; },
        function(i, j) { return j % 3 === 0; },
        function(i, j) { return (i + j) % 3 === 0; },
        function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0; },
        function(i, j) { return (i * j) % 2 + (i * j) % 3 === 0; },
        function(i, j) { return ((i * j) % 2 + (i * j) % 3) % 2 === 0; },
        function(i, j) { return ((i + j) % 2 + (i * j) % 3) % 2 === 0; }
    ];

    function BitBuffer() {
        this.buffer = [];
        this.length = 0;
    }

    BitBuffer.prototype.put = function(num, length) {
        for (var i = length - 1; i >= 0; i--) {
            this.buffer.push(((num >> i) & 1) === 1);
        }
        this.length += length;
    };

    BitBuffer.prototype.getBufferInByte = function() {
        var buf = [];
        for (var i = 0; i < this.buffer.length; i += 8) {
            var b = 0;
            for (var j = 0; j < 8; j++) {
                if (i + j < this.buffer.length && this.buffer[i + j]) {
                    b |= 1 << (7 - j);
                }
            }
            buf.push(b);
        }
        return buf;
    };

    function getTotalDataCodewords(version, errorLevel) {
        var rsBlock = RS_BLOCK_INFO[version][errorLevel];
        var total = 0;
        for (var i = 0; i < rsBlock.length; i += 3) {
            total += rsBlock[i] * rsBlock[i + 1];
        }
        return total;
    }

    function createData(data, version, errorLevel) {
        var buffer = new BitBuffer();
        buffer.put(4, 4);
        buffer.put(data.length, version <= 9 ? 8 : 16);
        for (var i = 0; i < data.length; i++) {
            buffer.put(data.charCodeAt(i), 8);
        }

        var totalData = getTotalDataCodewords(version, errorLevel);
        var bufLen = buffer.length;
        if (bufLen + 4 <= totalData * 8) {
            buffer.put(0, 4);
        } else {
            buffer.put(0, totalData * 8 - bufLen);
        }
        while (buffer.length % 8 !== 0) {
            buffer.put(0, 1);
        }
        var padBytes = totalData - buffer.getBufferInByte().length;
        for (var i = 0; i < padBytes; i++) {
            buffer.put((i % 2 === 0) ? 0xEC : 0x11, 8);
        }
        return buffer.getBufferInByte();
    }

    function getRSBlocks(version, errorLevel) {
        var rsBlock = RS_BLOCK_INFO[version][errorLevel];
        var blocks = [];
        for (var i = 0; i < rsBlock.length; i += 3) {
            var count = rsBlock[i];
            var dataCount = rsBlock[i + 1];
            var ecCount = rsBlock[i + 2];
            for (var j = 0; j < count; j++) {
                blocks.push({ dataCount: dataCount, ecCount: ecCount });
            }
        }
        return blocks;
    }

    function mergeInterleaveData(data, rsBlocks) {
        var dataBlocks = [];
        var ecBlocks = [];
        var offset = 0;
        var maxDataLength = 0;

        for (var i = 0; i < rsBlocks.length; i++) {
            var d = data.slice(offset, offset + rsBlocks[i].dataCount);
            offset += rsBlocks[i].dataCount;
            dataBlocks.push(d);
            maxDataLength = Math.max(maxDataLength, d.length);
        }

        var result = [];
        for (var i = 0; i < maxDataLength; i++) {
            for (var j = 0; j < dataBlocks.length; j++) {
                if (i < dataBlocks[j].length) {
                    result.push(dataBlocks[j][i]);
                }
            }
        }

        for (var i = 0; i < rsBlocks.length; i++) {
            var ec = rsEncode(dataBlocks[i], rsBlocks[i].ecCount);
            ecBlocks.push(ec);
        }

        var maxEcLength = 0;
        for (var i = 0; i < ecBlocks.length; i++) {
            maxEcLength = Math.max(maxEcLength, ecBlocks[i].length);
        }
        for (var i = 0; i < maxEcLength; i++) {
            for (var j = 0; j < ecBlocks.length; j++) {
                if (i < ecBlocks[j].length) {
                    result.push(ecBlocks[j][i]);
                }
            }
        }

        return result;
    }

    function getBestMaskPattern(model, errorLevel) {
        var minScore = Infinity;
        var bestPattern = 0;

        for (var pattern = 0; pattern < 8; pattern++) {
            var maskedModel = createMaskedModel(model, pattern);
            applyFormatInfo(maskedModel, FORMAT_INFO[errorLevel][pattern]);

            var score = getPenaltyScore(maskedModel);
            if (score < minScore) {
                minScore = score;
                bestPattern = pattern;
            }
        }

        return bestPattern;
    }

    function getPenaltyScore(model) {
        var size = model.getModuleCount();
        var score = 0;

        for (var r = 0; r < size; r++) {
            for (var c = 0; c < size - 4; c++) {
                if (model.isDark(r, c) && model.isDark(r, c + 1) && model.isDark(r, c + 2) &&
                    model.isDark(r, c + 3) && model.isDark(r, c + 4) &&
                    ((c > 0 && model.isDark(r, c - 1)) || (c + 5 < size && model.isDark(r, c + 5)))) {
                    score += 40;
                }
            }
        }

        for (var c = 0; c < size; c++) {
            for (var r = 0; r < size - 4; r++) {
                if (model.isDark(r, c) && model.isDark(r + 1, c) && model.isDark(r + 2, c) &&
                    model.isDark(r + 3, c) && model.isDark(r + 4, c) &&
                    ((r > 0 && model.isDark(r - 1, c)) || (r + 5 < size && model.isDark(r + 5, c)))) {
                    score += 40;
                }
            }
        }

        for (var r = 0; r < size - 1; r++) {
            for (var c = 0; c < size - 1; c++) {
                var dark = model.isDark(r, c);
                if (model.isDark(r + 1, c) === dark &&
                    model.isDark(r, c + 1) === dark &&
                    model.isDark(r + 1, c + 1) === dark) {
                    score += 3;
                }
            }
        }

        var darkCount = 0;
        for (var r = 0; r < size; r++) {
            for (var c = 0; c < size; c++) {
                if (model.isDark(r, c)) {
                    darkCount++;
                }
            }
        }
        var darkRatio = darkCount / (size * size);
        if (darkRatio < 0.4 || darkRatio > 0.6) {
            score += 40;
        }

        for (var r = 0; r < size; r++) {
            var lastColor = false;
            var sameCount = 0;
            for (var c = 0; c < size; c++) {
                var color = model.isDark(r, c);
                if (color === lastColor) {
                    sameCount++;
                } else {
                    sameCount = 1;
                    lastColor = color;
                }
                if (sameCount >= 5) {
                    score += 3;
                }
            }
        }

        for (var c = 0; c < size; c++) {
            var lastColor = false;
            var sameCount = 0;
            for (var r = 0; r < size; r++) {
                var color = model.isDark(r, c);
                if (color === lastColor) {
                    sameCount++;
                } else {
                    sameCount = 1;
                    lastColor = color;
                }
                if (sameCount >= 5) {
                    score += 3;
                }
            }
        }

        return score;
    }

    function QRModel(version, errorLevel) {
        this.version = version;
        this.errorLevel = errorLevel;
        this.size = 4 * version + 17;
        this.modules = new Array(this.size);
        this.isFunctionMap = new Array(this.size);
        for (var r = 0; r < this.size; r++) {
            this.modules[r] = new Array(this.size).fill(false);
            this.isFunctionMap[r] = new Array(this.size).fill(false);
        }
    }

    QRModel.prototype.setModule = function(row, col, isDark) {
        this.modules[row][col] = isDark;
    };

    QRModel.prototype.getModule = function(row, col) {
        return this.modules[row][col];
    };

    QRModel.prototype.isDark = function(row, col) {
        if (row < 0 || this.size <= row || col < 0 || this.size <= col) {
            throw new Error(row + "," + col);
        }
        return this.modules[row][col];
    };

    QRModel.prototype.getModuleCount = function() {
        return this.size;
    };

    QRModel.prototype.setupPositionProbePattern = function(row, col) {
        for (var r = -1; r <= 7; r++) {
            for (var c = -1; c <= 7; c++) {
                if (row + r <= -1 || this.size <= row + r ||
                    col + c <= -1 || this.size <= col + c) {
                    continue;
                }
                if ((0 <= r && r <= 6 && (c === 0 || c === 6)) ||
                    (0 <= c && c <= 6 && (r === 0 || r === 6)) ||
                    (2 <= r && r <= 4 && 2 <= c && c <= 4)) {
                    this.setModule(row + r, col + c, true);
                    this.isFunctionMap[row + r][col + c] = true;
                } else {
                    this.setModule(row + r, col + c, false);
                    this.isFunctionMap[row + r][col + c] = true;
                }
            }
        }
    };

    QRModel.prototype.setupPositionAdjustPattern = function(row, col) {
        for (var r = -2; r <= 2; r++) {
            for (var c = -2; c <= 2; c++) {
                this.setModule(row + r, col + c,
                    Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0));
                this.isFunctionMap[row + r][col + c] = true;
            }
        }
    };

    QRModel.prototype.setupTimingPattern = function() {
        for (var i = 8; i < this.size - 8; i++) {
            this.setModule(6, i, i % 2 === 0);
            this.isFunctionMap[6][i] = true;
            this.setModule(i, 6, i % 2 === 0);
            this.isFunctionMap[i][6] = true;
        }
    };

    QRModel.prototype.setupAlignmentPattern = function(positions) {
        for (var r = 0; r < positions.length; r++) {
            for (var c = 0; c < positions.length; c++) {
                if ((r === 0 && c === 0) || (r === 0 && c === positions.length - 1) ||
                    (r === positions.length - 1 && c === 0)) {
                    continue;
                }
                this.setupPositionAdjustPattern(positions[r], positions[c]);
            }
        }
    };

    QRModel.prototype.setupFunctionPattern = function() {
        this.setupPositionProbePattern(0, 0);
        this.setupPositionProbePattern(this.size - 7, 0);
        this.setupPositionProbePattern(0, this.size - 7);

        for (var i = 8; i < this.size - 8; i++) {
            this.isFunctionMap[8][i] = true;
            this.isFunctionMap[i][8] = true;
        }
        this.isFunctionMap[8][this.size - 8] = true;

        this.setupTimingPattern();

        var positions = ALIGNMENT_PATTERN_POSITIONS[this.version];
        if (positions.length > 0) {
            this.setupAlignmentPattern(positions);
        }

        this.setModule(4 * this.version + 9, 8, true);
        this.isFunctionMap[4 * this.version + 9][8] = true;
    };

    QRModel.prototype.setupData = function(data) {
        var inc = -1;
        var row = this.size - 1;
        var bitIndex = 7;
        var byteIndex = 0;

        for (var col = this.size - 1; col > 0; col -= 2) {
            if (col === 6) col--;

            while (true) {
                for (var c = 0; c < 2; c++) {
                    var actualCol = col - c;
                    if (!this.isFunctionMap[row][actualCol]) {
                        var dark = false;
                        if (byteIndex < data.length) {
                            dark = ((data[byteIndex] >>> bitIndex) & 1) === 1;
                        }
                        this.setModule(row, actualCol, dark);
                        bitIndex--;
                        if (bitIndex === -1) {
                            byteIndex++;
                            bitIndex = 7;
                        }
                    }
                }

                row += inc;

                if (row < 0 || this.size <= row) {
                    row -= inc;
                    inc = -inc;
                    break;
                }
            }
        }
    };

    function createMaskedModel(model, maskPattern) {
        var masked = new QRModel(model.version, model.errorLevel);
        for (var r = 0; r < model.size; r++) {
            for (var c = 0; c < model.size; c++) {
                var value = model.getModule(r, c);
                if (!model.isFunctionMap[r][c]) {
                    var mask = MASK_PATTERN[maskPattern](r, c);
                    value = value ^ mask;
                }
                masked.setModule(r, c, value);
                masked.isFunctionMap[r][c] = model.isFunctionMap[r][c];
            }
        }
        return masked;
    }

    function applyFormatInfo(model, formatInfo) {
        for (var i = 0; i < 6; i++) {
            model.setModule(8, i, (formatInfo & (1 << i)) !== 0);
            model.isFunctionMap[8][i] = true;
        }
        model.setModule(8, 7, (formatInfo & (1 << 6)) !== 0);
        model.isFunctionMap[8][7] = true;
        model.setModule(8, 8, (formatInfo & (1 << 7)) !== 0);
        model.isFunctionMap[8][8] = true;
        model.setModule(7, 8, (formatInfo & (1 << 8)) !== 0);
        model.isFunctionMap[7][8] = true;

        for (var i = 0; i < 6; i++) {
            model.setModule(5 - i, 8, (formatInfo & (1 << i)) !== 0);
            model.isFunctionMap[5 - i][8] = true;
        }

        for (var i = 0; i < 8; i++) {
            model.setModule(model.size - 1 - i, 8, (formatInfo & (1 << i)) !== 0);
            model.isFunctionMap[model.size - 1 - i][8] = true;
            model.setModule(8, model.size - 8 + i, (formatInfo & (1 << (i + 8))) !== 0);
            model.isFunctionMap[8][model.size - 8 + i] = true;
        }
        model.setModule(8, model.size - 8, true);
        model.isFunctionMap[8][model.size - 8] = true;
    }

    function applyVersionInfo(model, version) {
        if (version < 7) return;
        var bits = VERSION_INFO[version];
        for (var i = 0; i < 18; i++) {
            var bit = ((bits >> i) & 1) === 1;
            var row = Math.floor(i / 3);
            var col = i % 3;
            model.setModule(model.size - 11 + col, row, bit);
            model.isFunctionMap[model.size - 11 + col][row] = true;
            model.setModule(row, model.size - 11 + col, bit);
            model.isFunctionMap[row][model.size - 11 + col] = true;
        }
    }

    function findBestVersion(text) {
        var data = [];
        for (var i = 0; i < text.length; i++) {
            data.push(text.charCodeAt(i));
        }

        for (var version = 1; version <= 10; version++) {
            for (var level = 0; level < 4; level++) {
                var totalData = getTotalDataCodewords(version, level);
                if (data.length <= totalData) {
                    return { version: version, errorLevel: level };
                }
            }
        }
        return { version: 10, errorLevel: 0 };
    }

    function QRCode(text, options) {
        this.text = text;
        this.errorLevel = options && options.errorCorrectionLevel !== undefined ? options.errorCorrectionLevel : 1;
        this.version = options && options.version ? options.version : 0;
        this.maskPattern = options && options.maskPattern !== undefined ? options.maskPattern : -1;

        if (this.version === 0) {
            var best = findBestVersion(text);
            this.version = best.version;
            this.errorLevel = best.errorLevel;
        }
    }

    QRCode.prototype.renderToCanvas = function(canvas, cellSize) {
        cellSize = cellSize || 4;
        var modules = this.createModuleMatrix();
        var size = modules.length * cellSize;
        canvas.width = size;
        canvas.height = size;

        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#000000';

        for (var r = 0; r < modules.length; r++) {
            for (var c = 0; c < modules.length; c++) {
                if (modules[r][c]) {
                    ctx.fillRect(c * cellSize, r * cellSize, cellSize, cellSize);
                }
            }
        }
    };

    QRCode.prototype.createModuleMatrix = function() {
        var model = new QRModel(this.version, this.errorLevel);

        var data = createData(this.text, this.version, this.errorLevel);
        var rsBlocks = getRSBlocks(this.version, this.errorLevel);
        var mergedData = mergeInterleaveData(data, rsBlocks);

        model.setupFunctionPattern();
        model.setupData(mergedData);

        var bestPattern = this.maskPattern;
        if (bestPattern < 0) {
            bestPattern = getBestMaskPattern(model, this.errorLevel);
        }

        var masked = createMaskedModel(model, bestPattern);
        applyFormatInfo(masked, FORMAT_INFO[this.errorLevel][bestPattern]);
        applyVersionInfo(masked, this.version);

        var size = masked.getModuleCount();
        var result = new Array(size);
        for (var r = 0; r < size; r++) {
            result[r] = new Array(size);
            for (var c = 0; c < size; c++) {
                result[r][c] = masked.isDark(r, c);
            }
        }
        return result;
    };

    return QRCode;
});
