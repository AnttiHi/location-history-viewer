import { SaxesParser } from "saxes";

const localName = (name) => name.slice(name.indexOf(":") + 1);

// Reads XML in pieces of bytes, and throws if it is broken. Names are given without their prefix.
// open gets (tag, attributes, parent) and close gets (tag, text, parent, path), where path is the tags
// around the one that closes.
export function createXmlReader({ open = () => {}, close }) {
    const decoder = new TextDecoder();
    const parser = new SaxesParser();
    const path = [];
    let started = false;
    let text = "";

    const addText = (value) => { text += value; };
    parser.on("error", (error) => { throw error; });
    parser.on("text", addText);
    parser.on("cdata", addText);
    parser.on("opentag", ({ name, attributes }) => {
        const tag = localName(name);
        text = "";
        open(tag, attributes, path.at(-1));
        path.push(tag);
    });
    parser.on("closetag", () => {
        const tag = path.pop();
        close(tag, text, path.at(-1), path);
        text = "";
    });

    function write(piece) {
        // Some exporters put whitespace before the XML declaration.
        const part = started ? piece : piece.trimStart();
        if (part === "") return;
        started = true;
        parser.write(part);
    }

    return {
        write: (bytes) => write(decoder.decode(bytes, { stream: true })),
        end() {
            write(decoder.decode());
            parser.close();
        },
    };
}
