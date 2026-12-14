// FIT is a binary format: a header, messages and a checksum. A message is preceded somewhere by a
// definition, which lists the number, size and type of each field. The checksum is not compared, as
// some devices get it wrong and the loader reads those files too.
// Reading past the end would be a RangeError, which the import takes for running out of memory, so
// each place is checked first.
const TIMESTAMP = 253;

// The lowest five bits of a field's type -> how to read it, and the value that means "missing".
const BASE_TYPES = {
    0: ["getUint8", 1, 0xff],
    1: ["getInt8", 1, 0x7f],
    2: ["getUint8", 1, 0xff],
    3: ["getInt16", 2, 0x7fff],
    4: ["getUint16", 2, 0xffff],
    5: ["getInt32", 4, 0x7fffffff],
    6: ["getUint32", 4, 0xffffffff],
    10: ["getUint8", 1, 0],
    11: ["getUint16", 2, 0],
    12: ["getUint32", 4, 0],
};

// Reads the part that starts at the given place, and returns where it ends.
function readPart(bytes, start, onMessage) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerSize = bytes[start];
    if (start + 12 > bytes.length || headerSize < 12 || view.getUint32(start + 8) !== 0x2e464954 /* .FIT */) throw new Error("This is not a FIT file");

    const end = start + headerSize + view.getUint32(start + 4, true);
    if (end > bytes.length) throw new Error("The file is cut off");

    const definitions = {};
    let lastTime = null;
    let offset = start + headerSize;

    function readDefinition(hasDeveloperFields) {
        if (offset + 5 > end) throw new Error("A definition is cut off");
        const littleEndian = bytes[offset + 1] === 0;
        const definition = { number: view.getUint16(offset + 2, littleEndian), littleEndian, fields: new Map(), size: 0 };
        const fieldCount = bytes[offset + 4];
        offset += 5;
        for (let i = 0; i < fieldCount; i++, offset += 3) {
            const size = bytes[offset + 1];
            definition.fields.set(bytes[offset], { offset: definition.size, size, type: BASE_TYPES[bytes[offset + 2] & 31] });
            definition.size += size;
        }
        // Fields that apps have made up. Only their size matters, to get past them.
        if (hasDeveloperFields) {
            const developerFieldCount = bytes[offset++];
            for (let i = 0; i < developerFieldCount; i++, offset += 3) definition.size += bytes[offset + 1];
        }
        return definition;
    }

    function readMessage(definition, shortTime) {
        if (!definition) throw new Error("A message has no definition");
        const { number, littleEndian, fields, size } = definition;
        const messageStart = offset;
        offset += size;
        if (offset > end) throw new Error("A message is cut off");

        const read = (field) => {
            const { type, ...place } = fields.get(field) ?? {};
            // Lists and texts are not needed.
            if (!type || place.size !== type[1]) return null;
            const value = view[type[0]](messageStart + place.offset, littleEndian);
            return value === type[2] ? null : value;
        };
        // A short time has only the last five bits, and is within 32 seconds of the one before.
        const time = shortTime !== null && lastTime !== null ? lastTime + ((shortTime - lastTime) & 31) : read(TIMESTAMP);
        lastTime = time ?? lastTime;
        onMessage(number, (field) => (field === TIMESTAMP ? time : read(field)));
    }

    while (offset < end) {
        const header = bytes[offset++];
        if (header & 0x80) readMessage(definitions[(header >> 5) & 3], header & 31);
        else if (header & 0x40) definitions[header & 15] = readDefinition((header & 0x20) !== 0);
        else readMessage(definitions[header & 15], null);
    }
    return end + 2;
}

// Calls onMessage with the number of each message and a function that gives the value of a field by its
// number, or null if it is missing. Throws if the file is broken. A file can have several parts in a row.
export function readFitMessages(bytes, onMessage) {
    let offset = 0;
    do {
        offset = readPart(bytes, offset, onMessage);
    } while (offset < bytes.length);
}
