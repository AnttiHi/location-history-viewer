const QUOTE = 34;
const BACKSLASH = 92;
const OPEN = 123;
const CLOSE = 125;
const OPEN_LIST = 91;
const CLOSE_LIST = 93;

// Reads a JSON file that is too large to read at once. It only finds where each object in the lists at
// the top level starts and ends, and leaves the rest to JSON.parse. Each handler gets the objects in the
// list with its name. onList is called with the name when a list with a handler starts.
export function createJsonItemReader(handlers, onList = () => {}) {
    const keyDecoder = new TextDecoder();
    const decoder = new TextDecoder();
    let depth = 0;
    let inText = false;
    let escaped = false;
    let key = null; // the last text at the top level, while it is read
    let keyStart = -1;
    let handler = null;
    let pending = []; // pieces of an object that continues in the next piece of the file

    function finishItem(piece) {
        let text = "";
        for (const earlier of pending) text += decoder.decode(earlier, { stream: true });
        text += decoder.decode(piece);
        pending = [];
        handler(JSON.parse(text));
    }

    return {
        write(bytes) {
            let itemStart = pending.length > 0 ? 0 : -1;
            if (keyStart >= 0) keyStart = 0;
            for (let i = 0; i < bytes.length; i++) {
                const byte = bytes[i];
                if (inText) {
                    if (escaped) {
                        escaped = false;
                    } else if (byte === BACKSLASH) {
                        escaped = true;
                    } else if (byte === QUOTE) {
                        inText = false;
                        if (keyStart >= 0) key += keyDecoder.decode(bytes.subarray(keyStart, i));
                        keyStart = -1;
                    }
                } else if (byte === QUOTE) {
                    inText = true;
                    if (depth === 1) {
                        key = "";
                        keyStart = i + 1;
                    }
                } else if (byte === OPEN || byte === OPEN_LIST) {
                    depth++;
                    if (depth === 2 && byte === OPEN_LIST && Object.hasOwn(handlers, key ?? "")) {
                        handler = handlers[key];
                        onList(key);
                    } else if (depth === 3 && handler && byte === OPEN) {
                        itemStart = i;
                    }
                } else if (byte === CLOSE || byte === CLOSE_LIST) {
                    depth--;
                    if (depth === 2 && itemStart >= 0) {
                        finishItem(bytes.subarray(itemStart, i + 1));
                        itemStart = -1;
                    } else if (depth === 1) {
                        handler = null;
                    }
                }
            }
            if (itemStart >= 0) pending.push(bytes.slice(itemStart));
            if (keyStart >= 0) key += keyDecoder.decode(bytes.subarray(keyStart), { stream: true });
        },
        end() {
            if (depth !== 0 || inText) throw new Error("The file ends too early");
        },
    };
}
