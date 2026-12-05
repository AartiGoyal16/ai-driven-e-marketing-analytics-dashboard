const zlib = require('zlib');

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const ZIP64_EXTRA_HEADER_ID = 0x0001;

const DEFAULT_MAX_DECOMPRESSED_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per selected CSV
const DEFAULT_MAX_TOTAL_ARCHIVE_BYTES = 150 * 1024 * 1024; // 150 MB archive limit

const getPositiveIntLimit = (envVal, fallback) => {
    const parsed = parseInt(envVal || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const toSafeNumberSize = (bigVal, label) => {
    const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
    if (bigVal > maxSafe) {
        throw new Error(`ZIP64 ${label} exceeds safe JavaScript integer bounds.`);
    }
    return Number(bigVal);
};

/**
 * Parses ZIP64 Extended Information extra field (tag 0x0001) per PKWARE APPNOTE specification.
 */
function parseZip64ExtraField(extraBuffer, fields) {
    let { uncompressedSize, compressedSize, localHeaderOffset } = fields;
    let cursor = 0;

    while (cursor + 4 <= extraBuffer.length) {
        const headerId = extraBuffer.readUInt16LE(cursor);
        const dataSize = extraBuffer.readUInt16LE(cursor + 2);
        const blockStart = cursor + 4;
        const blockEnd = blockStart + dataSize;

        if (blockEnd > extraBuffer.length) {
            break;
        }

        if (headerId === ZIP64_EXTRA_HEADER_ID) {
            let valCursor = blockStart;
            if (uncompressedSize === 0xffffffff) {
                if (valCursor + 8 > blockEnd) {
                    throw new Error('Corrupt ZIP64 extra field: missing 64-bit uncompressed size.');
                }
                uncompressedSize = toSafeNumberSize(extraBuffer.readBigUInt64LE(valCursor), 'uncompressed size');
                valCursor += 8;
            }
            if (compressedSize === 0xffffffff) {
                if (valCursor + 8 > blockEnd) {
                    throw new Error('Corrupt ZIP64 extra field: missing 64-bit compressed size.');
                }
                compressedSize = toSafeNumberSize(extraBuffer.readBigUInt64LE(valCursor), 'compressed size');
                valCursor += 8;
            }
            if (localHeaderOffset === 0xffffffff) {
                if (valCursor + 8 > blockEnd) {
                    throw new Error('Corrupt ZIP64 extra field: missing 64-bit local header offset.');
                }
                localHeaderOffset = toSafeNumberSize(extraBuffer.readBigUInt64LE(valCursor), 'local header offset');
            }
            break;
        }

        cursor = blockEnd;
    }

    return { uncompressedSize, compressedSize, localHeaderOffset };
}

/**
 * Resolves EOCD + optional ZIP64 EOCD Central Directory bounds without decompressing any entries.
 */
function locateCentralDirectory(zipBuffer) {
    if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
        throw new Error('Invalid or empty ZIP payload.');
    }

    const minOffset = Math.max(0, zipBuffer.length - 65557);
    let eocdOffset = -1;
    for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
        if (zipBuffer.readUInt32LE(i) === EOCD_SIGNATURE) {
            eocdOffset = i;
            break;
        }
    }

    if (eocdOffset === -1) {
        throw new Error('ZIP End of Central Directory signature not found.');
    }

    let totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
    let centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
    let centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

    // Check for ZIP64 EOCD Locator immediately preceding EOCD (20 bytes)
    const locatorOffset = eocdOffset - 20;
    if (locatorOffset >= 0 && zipBuffer.readUInt32LE(locatorOffset) === ZIP64_EOCD_LOCATOR_SIGNATURE) {
        const zip64EocdOffset = toSafeNumberSize(zipBuffer.readBigUInt64LE(locatorOffset + 8), 'ZIP64 EOCD offset');
        if (
            zip64EocdOffset + 56 > zipBuffer.length ||
            zipBuffer.readUInt32LE(zip64EocdOffset) !== ZIP64_EOCD_SIGNATURE
        ) {
            throw new Error('Corrupt ZIP64 End of Central Directory record.');
        }
        if (totalEntries === 0xffff) {
            totalEntries = toSafeNumberSize(zipBuffer.readBigUInt64LE(zip64EocdOffset + 32), 'total entries');
        }
        if (centralDirSize === 0xffffffff) {
            centralDirSize = toSafeNumberSize(zipBuffer.readBigUInt64LE(zip64EocdOffset + 40), 'central dir size');
        }
        if (centralDirOffset === 0xffffffff) {
            centralDirOffset = toSafeNumberSize(zipBuffer.readBigUInt64LE(zip64EocdOffset + 48), 'central dir offset');
        }
    } else if (totalEntries === 0xffff || centralDirSize === 0xffffffff || centralDirOffset === 0xffffffff) {
        throw new Error('ZIP64 markers present without valid ZIP64 End of Central Directory locator.');
    }

    if (centralDirOffset < 0 || centralDirOffset >= zipBuffer.length) {
        throw new Error('Corrupt ZIP central directory offset.');
    }

    return { totalEntries, centralDirOffset, centralDirSize };
}

/**
 * Inspects ZIP Central Directory metadata entries without decompressing payloads.
 */
function listZipEntriesInMemory(zipBuffer, options = {}) {
    const maxTotalArchiveBytes = getPositiveIntLimit(
        options.maxTotalArchiveBytes ?? process.env.KAGGLE_MAX_TOTAL_ARCHIVE_BYTES,
        DEFAULT_MAX_TOTAL_ARCHIVE_BYTES
    );

    const { totalEntries, centralDirOffset } = locateCentralDirectory(zipBuffer);
    const entries = [];
    let cursor = centralDirOffset;
    let totalDeclaredUncompressedBytes = 0;

    for (let idx = 0; idx < totalEntries; idx++) {
        if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== CENTRAL_DIR_SIGNATURE) {
            throw new Error('Corrupt ZIP central directory entry.');
        }

        const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
        const compressedSize32 = zipBuffer.readUInt32LE(cursor + 20);
        const uncompressedSize32 = zipBuffer.readUInt32LE(cursor + 24);
        const fileNameLength = zipBuffer.readUInt16LE(cursor + 28);
        const extraFieldLength = zipBuffer.readUInt16LE(cursor + 30);
        const commentLength = zipBuffer.readUInt16LE(cursor + 32);
        const localHeaderOffset32 = zipBuffer.readUInt32LE(cursor + 42);

        if (cursor + 46 + fileNameLength + extraFieldLength + commentLength > zipBuffer.length) {
            throw new Error('Truncated ZIP central directory entry.');
        }

        const fileName = zipBuffer.toString('utf8', cursor + 46, cursor + 46 + fileNameLength);
        const extraStart = cursor + 46 + fileNameLength;
        const extraBuffer = zipBuffer.subarray(extraStart, extraStart + extraFieldLength);
        cursor = extraStart + extraFieldLength + commentLength;

        if (fileName.endsWith('/')) {
            continue;
        }

        const resolved = parseZip64ExtraField(extraBuffer, {
            uncompressedSize: uncompressedSize32,
            compressedSize: compressedSize32,
            localHeaderOffset: localHeaderOffset32,
        });

        totalDeclaredUncompressedBytes += resolved.uncompressedSize;
        if (totalDeclaredUncompressedBytes > maxTotalArchiveBytes) {
            throw new Error(
                `Archive decompressed size (${totalDeclaredUncompressedBytes} bytes) exceeds safety limit (${maxTotalArchiveBytes} bytes).`
            );
        }

        entries.push({
            fileName,
            compressionMethod,
            compressedSize: resolved.compressedSize,
            uncompressedSize: resolved.uncompressedSize,
            localHeaderOffset: resolved.localHeaderOffset,
        });
    }

    return entries;
}

/**
 * Decompresses a single entry from the in-memory ZIP Buffer while enforcing maxFileBytes limits.
 */
function decompressZipEntry(zipBuffer, entry, options = {}) {
    const maxFileBytes = getPositiveIntLimit(
        options.maxFileBytes ?? process.env.KAGGLE_MAX_DECOMPRESSED_FILE_BYTES,
        DEFAULT_MAX_DECOMPRESSED_FILE_BYTES
    );

    if (entry.uncompressedSize > maxFileBytes) {
        throw new Error(
            `ZIP entry '${entry.fileName}' exceeds maximum allowed uncompressed size (${maxFileBytes} bytes).`
        );
    }

    const offset = entry.localHeaderOffset;
    if (offset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(offset) !== LOCAL_FILE_SIGNATURE) {
        throw new Error(`Corrupt local file header for '${entry.fileName}'.`);
    }

    const localNameLen = zipBuffer.readUInt16LE(offset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(offset + 28);
    const dataStart = offset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;

    if (entry.compressedSize < 0 || dataStart > zipBuffer.length || dataEnd > zipBuffer.length) {
        throw new Error(`Truncated compressed payload for '${entry.fileName}'.`);
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    let contentBuffer;

    if (entry.compressionMethod === 0) {
        if (compressedSlice.length > maxFileBytes) {
            throw new Error(`Stored ZIP entry '${entry.fileName}' exceeds maxFileBytes limit (${maxFileBytes} bytes).`);
        }
        contentBuffer = Buffer.from(compressedSlice);
    } else if (entry.compressionMethod === 8) {
        try {
            contentBuffer = zlib.inflateRawSync(compressedSlice, { maxOutputLength: maxFileBytes });
        } catch (inflateErr) {
            if (inflateErr && inflateErr.code === 'ERR_BUFFER_TOO_LARGE') {
                throw new Error(
                    `Decompressed payload for '${entry.fileName}' exceeds ZIP-bomb safety limit (${maxFileBytes} bytes).`
                );
            }
            throw new Error(`Corrupt deflate stream for '${entry.fileName}': ${inflateErr.message}`);
        }
    } else {
        throw new Error(`Unsupported ZIP compression method (${entry.compressionMethod}) for '${entry.fileName}'.`);
    }

    return contentBuffer;
}

/**
 * Extracts all entries from an in-memory ZIP Buffer using Node's built-in zlib.
 * Supports standard 32-bit PKZIP and ZIP64 (Extra Field 0x0001 / ZIP64 EOCD).
 */
function extractZipEntriesInMemory(zipBuffer, options = {}) {
    const metadataEntries = listZipEntriesInMemory(zipBuffer, options);
    return metadataEntries.map((meta) => {
        const contentBuffer = decompressZipEntry(zipBuffer, meta, options);
        return {
            fileName: meta.fileName,
            compressionMethod: meta.compressionMethod,
            uncompressedSize: contentBuffer.length || meta.uncompressedSize,
            buffer: contentBuffer,
        };
    });
}

/**
 * Selects the target CSV entry from Central Directory metadata FIRST,
 * then decompresses only that single CSV entry in memory.
 */
function extractCsvTextFromZipBuffer(zipBuffer, preferredFileName = null, options = {}) {
    const metadataEntries = listZipEntriesInMemory(zipBuffer, options);
    const csvEntries = metadataEntries.filter((e) => e.fileName.toLowerCase().endsWith('.csv'));

    if (csvEntries.length === 0) {
        throw new Error('No CSV file found inside the Kaggle dataset archive.');
    }

    let selected = null;
    if (preferredFileName) {
        const targetLower = preferredFileName.trim().toLowerCase();
        selected = csvEntries.find(
            (e) => e.fileName.toLowerCase() === targetLower || e.fileName.toLowerCase().endsWith(`/${targetLower}`)
        );
    }

    if (!selected) {
        // Choose largest CSV file by header metadata before any decompression occurs
        selected = [...csvEntries].sort((a, b) => b.uncompressedSize - a.uncompressedSize)[0];
    }

    let contentBuffer = decompressZipEntry(zipBuffer, selected, options);
    const csvText = contentBuffer.toString('utf8');
    contentBuffer = null;

    return {
        fileName: selected.fileName,
        compressionMethod: selected.compressionMethod,
        availableFiles: csvEntries.map((e) => e.fileName),
        csvText,
    };
}

module.exports = {
    listZipEntriesInMemory,
    decompressZipEntry,
    extractZipEntriesInMemory,
    extractCsvTextFromZipBuffer,
};
